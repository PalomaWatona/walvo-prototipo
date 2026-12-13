-- Walvo: los prestadores postulan con un formulario y solo un administrador les da acceso.
--
-- Antes, cualquier cuenta podía elegir "entrar como profesional" y llamar a postular(). Ahora:
--   1. El link principal es solo para clientes. Quien quiere ofrecer servicios llena un formulario
--      sin crear cuenta (enviar_postulacion). La postulación queda pendiente y le llega un aviso por
--      correo al administrador (Edge Function avisar-postulacion).
--   2. Los documentos del formulario van al bucket privado "postulaciones", que solo ve el administrador.
--   3. Si el administrador la aprueba, la Edge Function aprobar-postulacion crea la cuenta (o usa la
--      que ya existía con ese correo) y llama a aprobar_postulacion(), que crea el prestador ya aprobado
--      con sus categorías y comunas. El prestador crea su propia clave con un enlace y entra por el
--      acceso de prestadores (prestadores.html).
--   4. postular() deja de estar disponible desde la API: ninguna cuenta se vuelve prestador por su cuenta.
--
-- Datos existentes: no cambia ninguno. Los prestadores que ya postularon desde su cuenta siguen igual
-- y el administrador los revisa como antes con verificar_prestador().

create type estado_postulacion as enum ('pendiente', 'aprobada', 'rechazada');

create table postulaciones (
  id               uuid primary key default gen_random_uuid(),
  tipo             tipo_prestador not null,
  nombre           text not null check (char_length(nombre) between 2 and 120),      -- nombre o razón social
  rut              text not null,
  contacto         text not null check (char_length(contacto) between 2 and 120),    -- quien postula; nombre de la cuenta
  correo           text not null check (char_length(correo) <= 254 and correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono         text check (char_length(telefono) <= 30),
  descripcion      text check (char_length(descripcion) <= 2000),
  categorias       smallint[] not null default '{}',
  comunas          integer[] not null default '{}',
  estado           estado_postulacion not null default 'pendiente',
  motivo_rechazo   text check (char_length(motivo_rechazo) <= 1000),
  creado_en        timestamptz not null default now(),
  revisado_en      timestamptz,
  revisado_por     uuid references usuarios (id) on delete set null,
  usuario_id       uuid references usuarios (id) on delete set null,      -- la cuenta creada al aprobar
  prestador_id     uuid references prestadores (id) on delete set null,   -- el prestador creado al aprobar
  aviso_enviado_en timestamptz                                            -- correo al administrador
);
-- Una sola postulación pendiente por correo y por RUT.
create unique index postulaciones_correo_pendiente on postulaciones (lower(correo)) where estado = 'pendiente';
create unique index postulaciones_rut_pendiente on postulaciones (rut) where estado = 'pendiente';
create index postulaciones_creado_idx on postulaciones (creado_en desc);

-- Solo el administrador las lee. Nadie escribe directo: todo pasa por las funciones de abajo.
alter table postulaciones enable row level security;
create policy postulaciones_admin on postulaciones for select to authenticated using ((select privado.es_admin()));
revoke insert, update, delete on postulaciones from anon, authenticated;

-- 1. Enviar una postulación: sin sesión (anon) o con sesión de cliente.
create function public.enviar_postulacion(p_tipo tipo_prestador, p_nombre text, p_rut text, p_contacto text,
                                          p_correo text, p_telefono text, p_descripcion text,
                                          p_categorias smallint[], p_comunas integer[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id     uuid;
  v_correo text := lower(trim(coalesce(p_correo, '')));
  v_rut    text := upper(trim(coalesce(p_rut, '')));
  v_cats   smallint[];
  v_coms   integer[];
begin
  if char_length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Falta el nombre o razón social'; end if;
  if char_length(trim(coalesce(p_contacto, ''))) < 2 then raise exception 'Falta tu nombre y apellido'; end if;
  if v_correo !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa tu correo: no parece válido'; end if;
  if v_rut !~ '^[0-9.]{7,10}-[0-9K]$' then raise exception 'El RUT debe tener el formato 12.345.678-9'; end if;
  if char_length(coalesce(p_descripcion, '')) > 2000 then raise exception 'La descripción puede tener hasta 2.000 caracteres'; end if;
  if char_length(coalesce(p_telefono, '')) > 30 then raise exception 'Revisa tu teléfono'; end if;

  select coalesce(array_agg(distinct c), '{}') into v_cats from unnest(coalesce(p_categorias, '{}')) c where c in (select id from categorias);
  select coalesce(array_agg(distinct c), '{}') into v_coms from unnest(coalesce(p_comunas, '{}')) c where c in (select id from comunas);
  if cardinality(v_cats) = 0 then raise exception 'Marca al menos una categoría de servicios'; end if;
  if cardinality(v_coms) = 0 then raise exception 'Marca al menos una comuna donde atiendes'; end if;

  if exists (select 1 from prestadores where rut = v_rut) then
    raise exception 'Ya hay un prestador registrado con ese RUT. Si es tuyo, entra por el acceso de prestadores';
  end if;
  if exists (select 1 from postulaciones where estado = 'pendiente' and (lower(correo) = v_correo or rut = v_rut)) then
    raise exception 'Ya tenemos una postulación tuya en revisión. Te avisaremos cuando la revisemos';
  end if;
  -- Freno contra envíos masivos: el formulario es público.
  if (select count(*) from postulaciones where creado_en > now() - interval '1 hour') >= 30 then
    raise exception 'Recibimos muchas postulaciones en la última hora. Intenta de nuevo más tarde';
  end if;

  insert into postulaciones (tipo, nombre, rut, contacto, correo, telefono, descripcion, categorias, comunas)
  values (p_tipo, trim(p_nombre), v_rut, trim(p_contacto), v_correo, nullif(trim(p_telefono), ''),
          nullif(trim(p_descripcion), ''), v_cats, v_coms)
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Ya tenemos una postulación tuya en revisión. Te avisaremos cuando la revisemos';
end $$;

-- 2. Documentos del formulario: bucket privado, hasta 10 MB por archivo, imágenes o PDF.
--    Ruta: <id de la postulación>/<tipo>-<marca de tiempo>.<extensión>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('postulaciones', 'postulaciones', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

-- Se puede adjuntar a una postulación pendiente durante la primera hora y hasta 6 archivos.
-- El id de la postulación solo lo conoce quien la envió.
create function privado.puede_adjuntar(p_carpeta text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from postulaciones p
                  where p.id::text = p_carpeta and p.estado = 'pendiente' and p.creado_en > now() - interval '1 hour')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'postulaciones' and (storage.foldername(o.name))[1] = p_carpeta) < 6
$$;
revoke execute on function privado.puede_adjuntar(text) from public;
grant execute on function privado.puede_adjuntar(text) to anon, authenticated, service_role;

create policy "postulaciones: adjuntar documentos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'postulaciones'
              and name ~ '^[0-9a-f-]{36}/(cedula|selfie|antecedentes|empresa)-[0-9]+\.[a-z0-9]{1,5}$'
              and privado.puede_adjuntar((storage.foldername(name))[1]));
create policy "postulaciones: ver si es administrador" on storage.objects for select to authenticated
  using (bucket_id = 'postulaciones' and (select privado.es_admin()));

-- 3. Rechazar: el administrador desde el panel.
create function public.rechazar_postulacion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _exigir_sesion();
begin
  if not privado.es_admin() then raise exception 'Solo un administrador de Walvo revisa postulaciones'; end if;
  update postulaciones
     set estado = 'rechazada', motivo_rechazo = nullif(trim(p_motivo), ''), revisado_en = now(), revisado_por = v_uid
   where id = p_id and estado = 'pendiente';
  if not found then raise exception 'Esta postulación ya fue revisada'; end if;
end $$;

-- 4. Aprobar: la llama solo la Edge Function aprobar-postulacion (con la clave de servidor), después de
--    comprobar que quien la pide es administrador y de crear o encontrar la cuenta del correo postulado.
create function public.aprobar_postulacion(p_id uuid, p_usuario uuid, p_admin uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p    postulaciones;
  v_id uuid;
begin
  if not exists (select 1 from usuarios where id = p_admin and es_admin) then
    raise exception 'Solo un administrador de Walvo aprueba postulaciones';
  end if;
  select * into p from postulaciones where id = p_id for update;
  if not found then raise exception 'No encontramos esa postulación'; end if;
  if p.estado <> 'pendiente' then raise exception 'Esta postulación ya fue revisada'; end if;
  if not exists (select 1 from usuarios where id = p_usuario) then raise exception 'No existe la cuenta del prestador'; end if;
  if exists (select 1 from prestadores where rut = p.rut) then raise exception 'Ya hay un prestador registrado con ese RUT'; end if;
  if p.tipo = 'independiente' and exists (select 1 from independientes where usuario_id = p_usuario) then
    raise exception 'Esa cuenta ya tiene un perfil de prestador independiente';
  end if;

  insert into prestadores (tipo, rut, nombre_visible, descripcion, estado_verificacion)
  values (p.tipo, p.rut, p.nombre, p.descripcion, 'aprobado')
  returning id into v_id;
  if p.tipo = 'independiente' then
    insert into independientes (prestador_id, usuario_id) values (v_id, p_usuario);
  else
    insert into empresas (prestador_id, razon_social) values (v_id, p.nombre);
    insert into empresa_miembros (empresa_id, usuario_id, rol) values (v_id, p_usuario, 'administrador');
  end if;
  insert into cobertura (comuna_id, prestador_id) select c, v_id from unnest(p.comunas) c where c in (select id from comunas);
  insert into prestador_categorias (prestador_id, categoria_id) select v_id, c from unnest(p.categorias) c where c in (select id from categorias);
  if p.telefono is not null then
    update usuarios set telefono = coalesce(telefono, p.telefono) where id = p_usuario;
  end if;

  update postulaciones
     set estado = 'aprobada', revisado_en = now(), revisado_por = p_admin, usuario_id = p_usuario, prestador_id = v_id
   where id = p_id;
  return v_id;
end $$;

-- La cuenta de Supabase Auth de un correo, para que la Edge Function sepa si ya existe y si ya entró alguna vez.
create function public.cuenta_por_correo(p_correo text) returns table (id uuid, ya_entro boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.last_sign_in_at is not null from auth.users u where lower(u.email) = lower(trim(p_correo)) limit 1
$$;

-- 5. Permisos
revoke execute on function public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[]) from public;
grant execute on function public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[])
  to anon, authenticated, service_role;
revoke execute on function public.rechazar_postulacion(uuid, text) from public, anon;
grant execute on function public.rechazar_postulacion(uuid, text) to authenticated, service_role;
revoke execute on function public.aprobar_postulacion(uuid, uuid, uuid), public.cuenta_por_correo(text) from public, anon, authenticated;
grant execute on function public.aprobar_postulacion(uuid, uuid, uuid), public.cuenta_por_correo(text) to service_role;

-- Ya no se postula desde una cuenta: solo con el formulario y la aprobación del administrador.
revoke execute on function public.postular(tipo_prestador, text, text, text, smallint[], integer[]) from authenticated;

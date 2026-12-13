-- Walvo: cuentas de cliente y cuentas profesionales separadas.
--
-- Cada cuenta elige al registrarse si va a contratar servicios (cliente) u ofrecerlos (prestador),
-- y no lo puede cambiar después desde la app. Con eso:
--   1. Solo una cuenta profesional puede postular como prestador o ser parte del equipo de una empresa.
--   2. Solo una cuenta de cliente puede contratar y pagar un servicio.
--   3. Solo un prestador aprobado por un administrador de Walvo puede crear o editar servicios,
--      y solo en las categorías que declaró al postular y que el administrador revisó.
-- Las reglas viven en la base (RLS y triggers), no solo en la interfaz: valen igual si alguien
-- llama a la API directamente con la clave pública.
--
-- Datos existentes: las cuentas que ya son prestador independiente o miembro de una empresa pasan
-- a ser profesionales; todas las demás quedan como clientes. El administrador (es_admin) sigue
-- siendo un permiso aparte.

-- 1. Tipo de cuenta
create type tipo_cuenta as enum ('cliente', 'prestador');

alter table usuarios add column tipo_cuenta tipo_cuenta not null default 'cliente';

update usuarios u
   set tipo_cuenta = 'prestador'
 where exists (select 1 from independientes i where i.usuario_id = u.id)
    or exists (select 1 from empresa_miembros m where m.usuario_id = u.id);

-- La columna no está en el permiso de edición de usuarios (nombre, teléfono, foto, comuna),
-- así que nadie la cambia desde la API. Un administrador la cambia en el SQL Editor si hace falta.

-- 2. El registro guarda el tipo que eligió la persona (metadato "tipo_cuenta" de Supabase Auth).
--    Cualquier otro valor, o ninguno, deja la cuenta como cliente.
create or replace function crear_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.usuarios (id, nombre, correo, tipo_cuenta)
  values (new.id,
          coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(new.email, '@', 1)),
          new.email,
          case when new.raw_user_meta_data ->> 'tipo_cuenta' = 'prestador' then 'prestador' else 'cliente' end::tipo_cuenta)
  on conflict (id) do nothing;
  return new;
end $$;

create function privado.tipo_cuenta(p_usuario uuid) returns tipo_cuenta
language sql stable security definer set search_path = public as $$
  select tipo_cuenta from usuarios where id = p_usuario
$$;
revoke execute on function privado.tipo_cuenta(uuid) from public;
grant execute on function privado.tipo_cuenta(uuid) to authenticated, service_role;

-- 3. Solo cuentas profesionales administran un prestador o trabajan en una empresa.
--    postular() inserta en estas tablas, así que una cuenta de cliente recibe este error al postular.
create function privado.exigir_cuenta_prestador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if privado.tipo_cuenta(new.usuario_id) is distinct from 'prestador' then
    raise exception 'Esta es una cuenta de cliente. Para ofrecer servicios en Walvo crea una cuenta profesional.'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger independientes_solo_profesionales before insert or update of usuario_id on independientes
  for each row execute function privado.exigir_cuenta_prestador();
create trigger miembros_solo_profesionales before insert or update of usuario_id on empresa_miembros
  for each row execute function privado.exigir_cuenta_prestador();

-- 4. Solo cuentas de cliente contratan. contratar() inserta la solicitud, así que el error llega desde ahí.
create function privado.exigir_cuenta_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if privado.tipo_cuenta(new.cliente_id) is distinct from 'cliente' then
    raise exception 'Las cuentas profesionales no contratan servicios. Para contratar usa una cuenta de cliente.'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger solicitudes_solo_clientes before insert on solicitudes
  for each row execute function privado.exigir_cuenta_cliente();

revoke execute on function privado.exigir_cuenta_prestador(), privado.exigir_cuenta_cliente()
  from public, anon, authenticated;

-- 5. Publicar servicios: cuenta profesional que administra un prestador aprobado, en una de sus categorías.
create function privado.puede_publicar(p_prestador uuid, p_categoria smallint) returns boolean
language sql stable security definer set search_path = public as $$
  select privado.tipo_cuenta((select auth.uid())) = 'prestador'
     and p_prestador in (select privado.mis_prestadores())
     and exists (select 1 from prestadores p where p.id = p_prestador and p.estado_verificacion = 'aprobado')
     and exists (select 1 from prestador_categorias pc where pc.prestador_id = p_prestador and pc.categoria_id = p_categoria)
$$;
revoke execute on function privado.puede_publicar(uuid, smallint) from public;
grant execute on function privado.puede_publicar(uuid, smallint) to authenticated, service_role;

drop policy servicios_alta on servicios;
drop policy servicios_edicion on servicios;

create policy servicios_alta on servicios for insert to authenticated
  with check (privado.puede_publicar(prestador_id, categoria_id));
create policy servicios_edicion on servicios for update to authenticated
  using (privado.puede_publicar(prestador_id, categoria_id))
  with check (privado.puede_publicar(prestador_id, categoria_id));

-- El prestador edita el contenido y si está activo; el id y la búsqueda los maneja la base.
revoke insert, update on servicios from anon, authenticated;
grant insert (prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo) on servicios to authenticated;
grant update (categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo) on servicios to authenticated;

-- 6. Documentos: un prestador pendiente puede subir los que le falten (ya podía; ahora también exige cuenta profesional).
drop policy documentos_alta on documentos;
create policy documentos_alta on documentos for insert to authenticated
  with check (privado.tipo_cuenta((select auth.uid())) = 'prestador'
              and prestador_id in (select privado.mis_prestadores())
              and exists (select 1 from prestadores p
                           where p.id = prestador_id and p.estado_verificacion = 'pendiente'));

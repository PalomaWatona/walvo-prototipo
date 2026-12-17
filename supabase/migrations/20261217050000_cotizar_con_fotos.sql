-- Walvo: cotizar con fotos.
--
-- El cliente saca fotos de lo que necesita (el mueble roto, lo que hay que trasladar), escribe qué quiere y en qué
-- comuna, y los prestadores de esa categoría que atienden ahí le mandan un precio. El cliente elige una oferta y
-- la agenda con el mismo flujo de siempre: calendario del servicio, pago con saldo y custodia.
--
-- 1. cotizaciones: lo que pide el cliente (categoría, comuna, descripción, fecha deseada). Queda abierta 7 días.
-- 2. cotizacion_fotos: de 1 a 5 fotos por cotización, en el bucket privado "cotizaciones".
-- 3. cotizacion_ofertas: una oferta por prestador y cotización, atada a uno de sus servicios activos de esa
--    categoría (de ahí salen la duración, el calendario y lo que incluye) y con su propio precio y una nota.
-- 4. Quién ve qué:
--    - El cliente ve sus cotizaciones, sus fotos y las ofertas que recibió.
--    - Un prestador aprobado ve las cotizaciones abiertas de una categoría en la que tiene un servicio activo y de
--      una comuna que cubre, con sus fotos, pero sin el nombre ni ningún dato del cliente
--      (cotizaciones_para_prestador). También ve las que ya ofertó.
--    - Un administrador ve todo.
--    Las descripciones y las notas no pueden traer datos de contacto (contiene_contacto, igual que el chat).
-- 5. contratar() recibe p_oferta: con ella cobra el precio ofrecido en vez del precio del servicio, revisa que la
--    oferta sea para ese cliente, ese servicio y esa comuna, y marca la cotización como contratada. Es la misma
--    función de 20261214060000_ubicacion_en_mapa.sql con ese parámetro al final; se borra la versión anterior para
--    que no queden dos con el mismo nombre. Si después el prestador rechaza la solicitud, no la acepta a tiempo o
--    el cliente la cancela, la cotización vuelve a quedar abierta con las demás ofertas.
--
-- La app no escribe directo en estas tablas: todo pasa por las funciones de abajo (security definer). Lo único
-- que se sube directo son las fotos, al bucket, en la carpeta de la cotización nueva.

-- 1. Tablas
create type estado_cotizacion as enum ('abierta', 'contratada', 'cerrada');
create type estado_oferta     as enum ('enviada', 'aceptada', 'no_elegida', 'retirada');

create table cotizaciones (
  id             uuid primary key,                          -- lo genera el navegador: es la carpeta de las fotos
  numero         bigint generated always as identity (start with 501) unique,   -- C-501 para mostrar
  cliente_id     uuid not null references usuarios (id) on delete cascade,
  categoria_id   smallint not null references categorias (id),
  comuna_id      integer not null references comunas (id),
  descripcion    text not null check (char_length(descripcion) between 10 and 1000),
  fecha_deseada  date,
  estado         estado_cotizacion not null default 'abierta',
  vence_en       timestamptz not null default now() + interval '7 days',
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index cot_cliente_idx  on cotizaciones (cliente_id, creado_en desc);
create index cot_abiertas_idx on cotizaciones (categoria_id, comuna_id, vence_en) where estado = 'abierta';

create table cotizacion_fotos (
  cotizacion_id uuid references cotizaciones (id) on delete cascade,
  n             smallint check (n between 1 and 5),
  archivo_path  text not null unique,                       -- <cotización>/<n>.<ext> en el bucket "cotizaciones"
  primary key (cotizacion_id, n)
);

create table cotizacion_ofertas (
  id             uuid primary key default gen_random_uuid(),
  cotizacion_id  uuid not null references cotizaciones (id) on delete cascade,
  prestador_id   uuid not null references prestadores (id) on delete cascade,
  servicio_id    uuid not null references servicios (id),
  precio_clp     integer not null check (precio_clp between 1000 and 10000000),
  nota           text check (char_length(nota) <= 500),
  estado         estado_oferta not null default 'enviada',
  autor_id       uuid references usuarios (id),
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (cotizacion_id, prestador_id)
);
create index ofertas_prestador_idx on cotizacion_ofertas (prestador_id, creado_en desc);

alter table solicitudes add column oferta_id uuid unique references cotizacion_ofertas (id);
-- Las columnas de solicitudes se leen con permiso columna por columna (20261214000000).
grant select (oferta_id) on solicitudes to anon, authenticated;

-- 2. Seguridad: RLS. Nadie escribe directo (la migración 20261214080000 ya deja las tablas nuevas sin permisos
--    de escritura para la API) y anon no lee nada.
alter table cotizaciones       enable row level security;
alter table cotizacion_fotos   enable row level security;
alter table cotizacion_ofertas enable row level security;
revoke all on cotizaciones, cotizacion_fotos, cotizacion_ofertas from anon;
revoke insert, update, delete, truncate, references, trigger on cotizaciones, cotizacion_fotos, cotizacion_ofertas from authenticated;

-- El cliente ve las ofertas, pero no quién de la empresa la escribió (autor_id).
revoke select on cotizacion_ofertas from authenticated;
grant select (id, cotizacion_id, prestador_id, servicio_id, precio_clp, nota, estado, creado_en, actualizado_en)
  on cotizacion_ofertas to authenticated;

create policy cotizaciones_lectura on cotizaciones for select to authenticated
  using (cliente_id = (select auth.uid()) or (select privado.es_admin()));
create policy cotizacion_fotos_lectura on cotizacion_fotos for select to authenticated
  using (exists (select 1 from cotizaciones c where c.id = cotizacion_id));          -- hereda la regla de arriba
create policy cotizacion_ofertas_lectura on cotizacion_ofertas for select to authenticated
  using (prestador_id in (select privado.mis_prestadores())
         or exists (select 1 from cotizaciones c where c.id = cotizacion_id));      -- el cliente y el administrador

-- ¿Puede este prestador (de quien llama) ver esta cotización? Abierta y vigente, de una categoría en la que tiene
-- un servicio activo, de una comuna que cubre y de otro cliente. O una que ya ofertó.
create function privado.prestador_ve_cotizacion(p_cotizacion uuid, p_prestador uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_prestador in (select privado.mis_prestadores())
     and exists (select 1 from prestadores p where p.id = p_prestador and p.estado_verificacion = 'aprobado')
     and exists (
       select 1 from cotizaciones c
        where c.id = p_cotizacion
          and c.cliente_id is distinct from (select auth.uid())
          and (exists (select 1 from cotizacion_ofertas o where o.cotizacion_id = c.id and o.prestador_id = p_prestador)
               or (c.estado = 'abierta' and c.vence_en > now()
                   and exists (select 1 from cobertura cb where cb.prestador_id = p_prestador and cb.comuna_id = c.comuna_id)
                   and exists (select 1 from servicios s where s.prestador_id = p_prestador and s.categoria_id = c.categoria_id and s.activo))))
$$;

-- Una foto la ve su cliente, un administrador o un prestador que puede ver su cotización.
create function privado.puede_ver_foto_cotizacion(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cotizacion_fotos f
                   join cotizaciones c on c.id = f.cotizacion_id
                  where f.archivo_path = p_path
                    and (c.cliente_id = (select auth.uid()) or privado.es_admin()
                         or exists (select 1 from privado.mis_prestadores() m
                                     where privado.prestador_ve_cotizacion(c.id, m))))
$$;

-- Hasta 5 fotos en la carpeta de una cotización que todavía no se envía, y solo si nadie más subió fotos ahí.
-- Además, hasta 60 fotos por persona en 24 horas (10 cotizaciones de 5 fotos y algunos reintentos), para que
-- nadie use el bucket como disco.
create function privado.puede_subir_foto_cotizacion(p_carpeta text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from cotizaciones c where c.id::text = p_carpeta)
     and not exists (select 1 from storage.objects o
                      where o.bucket_id = 'cotizaciones' and (storage.foldername(o.name))[1] = p_carpeta
                        and o.owner_id is distinct from (select auth.uid())::text)
     and (select count(*) from storage.objects o
           where o.bucket_id = 'cotizaciones' and (storage.foldername(o.name))[1] = p_carpeta) < 5
     and (select count(*) from storage.objects o
           where o.bucket_id = 'cotizaciones' and o.owner_id = (select auth.uid())::text
             and o.created_at > now() - interval '1 day') < 60
$$;

revoke execute on function privado.prestador_ve_cotizacion(uuid, uuid), privado.puede_ver_foto_cotizacion(text),
  privado.puede_subir_foto_cotizacion(text) from public;
grant execute on function privado.prestador_ve_cotizacion(uuid, uuid), privado.puede_ver_foto_cotizacion(text),
  privado.puede_subir_foto_cotizacion(text) to authenticated, service_role;

-- 3. Fotos: bucket privado, hasta 5 MB por foto, solo JPG, PNG o WebP. La app achica cada foto y la vuelve a
--    guardar como JPG antes de subirla, lo que además le quita los datos de ubicación que trae la foto del celular.
--    Ruta: <id de la cotización>/<n>.<extensión>. No lleva el id del cliente, para que el prestador no lo vea;
--    quién subió cada foto lo dice owner_id, que Storage llena con la sesión.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cotizaciones', 'cotizaciones', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "cotizaciones: subir fotos propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'cotizaciones'
              and name ~ '^[0-9a-f-]{36}/[1-5]\.(jpg|png|webp)$'
              and owner_id = (select auth.uid())::text
              and privado.puede_subir_foto_cotizacion((storage.foldername(name))[1]));
create policy "cotizaciones: ver fotos" on storage.objects for select to authenticated
  using (bucket_id = 'cotizaciones'
         and (owner_id = (select auth.uid())::text or privado.puede_ver_foto_cotizacion(name)));

-- 4. Pedir una cotización: el navegador sube primero las fotos a <p_id>/ y después llama a esta función,
--    que registra las fotos que encuentra en esa carpeta (al menos 1, hasta 5).
create function pedir_cotizacion(p_id uuid, p_categoria smallint, p_comuna integer, p_descripcion text,
                                 p_fecha_deseada date default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := _exigir_sesion();
  v_texto  text := trim(coalesce(p_descripcion, ''));
  v_numero bigint;
  v_fotos  integer;
begin
  if p_id is null then raise exception 'Falta el identificador de la cotización'; end if;
  if not exists (select 1 from categorias where id = p_categoria and activa) then raise exception 'Elige una categoría'; end if;
  if not exists (select 1 from comunas where id = p_comuna) then raise exception 'Elige una comuna'; end if;
  if char_length(v_texto) < 10 then raise exception 'Cuenta qué necesitas (al menos 10 caracteres)'; end if;
  if char_length(v_texto) > 1000 then raise exception 'La descripción puede tener hasta 1000 caracteres'; end if;
  if contiene_contacto(v_texto) then
    raise exception 'Quita los teléfonos, correos, enlaces o redes sociales de la descripción. Los datos de contacto se comparten recién después del primer servicio';
  end if;
  if p_fecha_deseada is not null and (p_fecha_deseada < (now() at time zone 'America/Santiago')::date
                                      or p_fecha_deseada > (now() at time zone 'America/Santiago')::date + 180) then
    raise exception 'La fecha deseada tiene que ser desde hoy y dentro de los próximos 6 meses';
  end if;
  -- Para que nadie llene la bandeja de los prestadores: hasta 5 abiertas a la vez y 10 por día.
  perform pg_advisory_xact_lock(hashtext('cotizar:' || v_uid::text));
  if (select count(*) from cotizaciones where cliente_id = v_uid and estado = 'abierta' and vence_en > now()) >= 5 then
    raise exception 'Ya tienes 5 cotizaciones abiertas. Cierra alguna o espera a que venzan para pedir otra';
  end if;
  if (select count(*) from cotizaciones where cliente_id = v_uid and creado_en > now() - interval '1 day') >= 10 then
    raise exception 'Ya pediste 10 cotizaciones hoy. Vuelve a intentarlo mañana';
  end if;
  if exists (select 1 from cotizaciones where id = p_id) then raise exception 'Esta cotización ya se envió'; end if;

  select count(*) into v_fotos from storage.objects o
   where o.bucket_id = 'cotizaciones' and (storage.foldername(o.name))[1] = p_id::text
     and o.owner_id = v_uid::text and o.name ~ '^[0-9a-f-]{36}/[1-5]\.(jpg|png|webp)$';
  if v_fotos = 0 then raise exception 'Sube al menos una foto de lo que necesitas'; end if;

  insert into cotizaciones (id, cliente_id, categoria_id, comuna_id, descripcion, fecha_deseada)
  values (p_id, v_uid, p_categoria, p_comuna, v_texto, p_fecha_deseada)
  returning numero into v_numero;
  insert into cotizacion_fotos (cotizacion_id, n, archivo_path)
  select p_id, substring(o.name from '/([1-5])\.[a-z]+$')::smallint, o.name
    from storage.objects o
   where o.bucket_id = 'cotizaciones' and (storage.foldername(o.name))[1] = p_id::text
     and o.owner_id = v_uid::text and o.name ~ '^[0-9a-f-]{36}/[1-5]\.(jpg|png|webp)$'
  on conflict (cotizacion_id, n) do nothing;   -- 1.jpg y 1.png: vale la primera
  return v_numero;
end $$;

-- El cliente cierra su cotización: ya no recibe ofertas y las que tenía quedan como no elegidas.
create function cerrar_cotizacion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _exigir_sesion();
begin
  update cotizaciones set estado = 'cerrada', actualizado_en = now()
   where id = p_id and cliente_id = v_uid and estado = 'abierta';
  if not found then raise exception 'Esta cotización ya no está abierta'; end if;
  update cotizacion_ofertas set estado = 'no_elegida', actualizado_en = now()
   where cotizacion_id = p_id and estado = 'enviada';
end $$;

-- 5. Lo que ve el prestador: cotizaciones abiertas para él y las que ya ofertó (últimos 60 días), con las rutas de
--    sus fotos. Sin el nombre ni el id del cliente.
create function cotizaciones_para_prestador() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x ->> 'creado_en' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'id', c.id, 'numero', c.numero, 'categoria_id', c.categoria_id, 'comuna_id', c.comuna_id,
               'descripcion', c.descripcion, 'fecha_deseada', c.fecha_deseada, 'creado_en', c.creado_en,
               'vence_en', c.vence_en, 'prestador_id', m.id,
               'estado', case when c.estado = 'abierta' and c.vence_en <= now() then 'vencida' else c.estado::text end,
               'fotos', coalesce((select jsonb_agg(f.archivo_path order by f.n) from cotizacion_fotos f where f.cotizacion_id = c.id), '[]'::jsonb),
               'mi_oferta', (select jsonb_build_object('id', o.id, 'servicio_id', o.servicio_id, 'precio_clp', o.precio_clp,
                                                       'nota', o.nota, 'estado', o.estado, 'actualizado_en', o.actualizado_en)
                               from cotizacion_ofertas o where o.cotizacion_id = c.id and o.prestador_id = m.id)) as x
        from privado.mis_prestadores() m(id)
        join cotizaciones c on c.creado_en > now() - interval '60 days'
       where privado.prestador_ve_cotizacion(c.id, m.id)
    ) t
$$;

-- 6. El prestador manda (o cambia) su precio. Lo puede cambiar o retirar mientras el cliente no elija.
create function ofertar_cotizacion(p_cotizacion uuid, p_servicio uuid, p_precio integer, p_nota text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := _exigir_sesion();
  v_cot  cotizaciones;
  v_serv servicios;
  v_nota text := nullif(trim(coalesce(p_nota, '')), '');
  v_id   uuid;
begin
  select * into v_serv from servicios where id = p_servicio and activo and prestador_id in (select privado.mis_prestadores());
  if not found then raise exception 'Elige uno de tus servicios activos'; end if;
  if not exists (select 1 from prestadores where id = v_serv.prestador_id and estado_verificacion = 'aprobado') then
    raise exception 'Solo un prestador aprobado por Walvo puede enviar ofertas';
  end if;
  select * into v_cot from cotizaciones where id = p_cotizacion for update;
  if not found or not privado.prestador_ve_cotizacion(p_cotizacion, v_serv.prestador_id) then
    raise exception 'No encontramos esta cotización';
  end if;
  if v_cot.estado <> 'abierta' or v_cot.vence_en <= now() then raise exception 'Esta cotización ya no recibe ofertas'; end if;
  if v_serv.categoria_id <> v_cot.categoria_id then raise exception 'El servicio tiene que ser de la categoría de la cotización'; end if;
  if not exists (select 1 from cobertura where prestador_id = v_serv.prestador_id and comuna_id = v_cot.comuna_id) then
    raise exception 'No atiendes en la comuna de esta cotización';
  end if;
  if p_precio is null or p_precio < 1000 or p_precio > 10000000 then
    raise exception 'El precio tiene que estar entre $1.000 y $10.000.000';
  end if;
  if char_length(v_nota) > 500 then raise exception 'La nota puede tener hasta 500 caracteres'; end if;
  if contiene_contacto(v_nota) then
    raise exception 'Quita los teléfonos, correos, enlaces o redes sociales de la nota. Los datos de contacto se comparten recién después del primer servicio';
  end if;
  -- Sin horarios el cliente no podría agendar la oferta.
  if not exists (select 1 from servicio_horarios h where h.servicio_id = p_servicio
                  and h.fecha >= (now() at time zone 'America/Santiago')::date) then
    raise exception 'Ese servicio no tiene horarios publicados. Agrega días en Mis servicios para que el cliente pueda agendar tu oferta';
  end if;

  insert into cotizacion_ofertas (cotizacion_id, prestador_id, servicio_id, precio_clp, nota, autor_id)
  values (p_cotizacion, v_serv.prestador_id, p_servicio, p_precio, v_nota, v_uid)
  on conflict (cotizacion_id, prestador_id) do update
     set servicio_id = excluded.servicio_id, precio_clp = excluded.precio_clp, nota = excluded.nota,
         autor_id = excluded.autor_id, estado = 'enviada', actualizado_en = now()
   where cotizacion_ofertas.estado in ('enviada', 'retirada')
  returning id into v_id;
  if v_id is null then raise exception 'Tu oferta ya no se puede cambiar'; end if;
  return v_id;
end $$;

create function retirar_oferta(p_oferta uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _exigir_sesion();
  update cotizacion_ofertas set estado = 'retirada', actualizado_en = now()
   where id = p_oferta and estado = 'enviada' and prestador_id in (select privado.mis_prestadores());
  if not found then raise exception 'Esta oferta ya no se puede retirar'; end if;
end $$;

-- 7. Contratar una oferta: el precio de la solicitud sale de la oferta.
create or replace function completar_solicitud() returns trigger
language plpgsql set search_path = public as $$
begin
  select s.prestador_id, s.precio_clp into new.prestador_id, new.precio_clp
  from servicios s where s.id = new.servicio_id and s.activo;
  if not found then raise exception 'Servicio no disponible'; end if;
  if new.oferta_id is not null then
    select o.precio_clp into new.precio_clp from cotizacion_ofertas o
     where o.id = new.oferta_id and o.servicio_id = new.servicio_id;
    if not found then raise exception 'La oferta no corresponde a este servicio'; end if;
  end if;
  new.acepta_antes_de := coalesce(new.acepta_antes_de, now() + interval '24 hours');
  return new;
end $$;

drop function contratar(uuid, integer, text, date, time, text, text, numeric, numeric);
create function contratar(p_servicio uuid, p_comuna integer, p_direccion text, p_fecha date, p_hora time,
                          p_indicaciones text default null, p_medio text default 'Dinero en cuenta',
                          p_latitud numeric default null, p_longitud numeric default null, p_oferta uuid default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := _exigir_sesion();
  v_serv   servicios;
  v_prest  prestadores;
  v_oferta cotizacion_ofertas;
  v_cot    cotizaciones;
  v_precio integer;
  v_inicio timestamptz := (p_fecha + p_hora) at time zone 'America/Santiago';
  v_min    integer;
  v_codigo text := lpad(((get_byte(gen_random_bytes(2), 0) * 256 + get_byte(gen_random_bytes(2), 1)) % 9000 + 1000)::text, 4, '0');
  v_cargo  integer := (_config()).cargo_servicio_clp;
  v_total  integer;
  v_acepta timestamptz;
  v_antes  interval;
  v_id     uuid;
  v_numero bigint;
begin
  select * into v_serv from servicios where id = p_servicio and activo;
  if not found then raise exception 'Este servicio ya no está disponible'; end if;
  select * into v_prest from prestadores where id = v_serv.prestador_id and estado_verificacion = 'aprobado';
  if not found then raise exception 'Este prestador no está disponible'; end if;
  if v_prest.id in (select mis_prestadores()) then raise exception 'No puedes contratar tus propios servicios'; end if;
  if not exists (select 1 from cobertura where prestador_id = v_prest.id and comuna_id = p_comuna) then
    raise exception 'El prestador no atiende en esa comuna';
  end if;
  if coalesce(trim(p_direccion), '') = '' then raise exception 'Falta la dirección'; end if;
  -- Precio cotizado: la oferta tiene que ser de una cotización abierta de este cliente, para este servicio y comuna.
  v_precio := v_serv.precio_clp;
  if p_oferta is not null then
    select * into v_oferta from cotizacion_ofertas where id = p_oferta for update;
    if found then select * into v_cot from cotizaciones where id = v_oferta.cotizacion_id for update; end if;
    if v_oferta.id is null or v_cot.cliente_id is distinct from v_uid then raise exception 'No encontramos esta oferta'; end if;
    if v_cot.estado <> 'abierta' or v_cot.vence_en <= now() or v_oferta.estado <> 'enviada' then
      raise exception 'Esta oferta ya no está disponible';
    end if;
    if v_oferta.servicio_id <> p_servicio then raise exception 'La oferta no corresponde a este servicio'; end if;
    if v_cot.comuna_id <> p_comuna then raise exception 'La oferta es para la comuna de tu cotización'; end if;
    v_precio := v_oferta.precio_clp;
  end if;
  -- Punto en el mapa: los dos valores o ninguno, y dentro de Chile continental.
  if (p_latitud is null) <> (p_longitud is null) then raise exception 'Falta la latitud o la longitud del punto en el mapa'; end if;
  if p_latitud is not null and not _coordenadas_en_chile(p_latitud, p_longitud) then
    raise exception 'El punto marcado en el mapa no está en Chile';
  end if;
  -- Urgencia: desde 30 minutos antes. Los demás servicios, desde 2 horas antes.
  v_antes := case when v_serv.urgencia then interval '30 minutes' else interval '2 hours' end;
  if v_inicio < now() + v_antes then raise exception 'Elige una fecha y hora futuras'; end if;
  -- Plazo para aceptar: 15 minutos si es una urgencia para las próximas 2 horas; si no, 24 horas.
  -- En todos los casos termina 30 minutos antes de la hora del servicio, pero nunca dura menos de 15 minutos.
  v_acepta := now() + case when v_serv.urgencia and v_inicio < now() + interval '2 hours'
                           then interval '15 minutes' else interval '24 hours' end;
  v_acepta := greatest(least(v_acepta, v_inicio - interval '30 minutes'), now() + interval '15 minutes');
  if p_medio is distinct from 'Dinero en cuenta' then
    raise exception 'Los servicios se pagan solo con tu saldo en Walvo. Recarga tu saldo por transferencia o con Webpay.';
  end if;
  v_cargo := coalesce(v_cargo, 0);
  v_total := v_precio + v_cargo;
  -- Aviso temprano, antes de tomar la hora. El descuento de abajo vuelve a revisar con el candado puesto.
  if _saldo(v_uid) < v_total then
    raise exception 'Tu saldo en Walvo (%) no alcanza para pagar %. Recarga tu saldo para contratar este servicio.',
      formato_clp(_saldo(v_uid)), formato_clp(v_total);
  end if;

  -- Dos clientes que eligen la misma hora al mismo tiempo: el segundo espera y ve la hora ocupada.
  perform pg_advisory_xact_lock(hashtext('agenda:' || v_prest.id::text));
  v_min := coalesce(v_serv.duracion_min, 60);
  if not exists (select 1 from servicio_horarios h
                  where h.servicio_id = p_servicio and h.fecha = p_fecha and h.desde <= p_hora
                    and extract(epoch from p_hora) / 60 + v_min <= extract(epoch from h.hasta) / 60) then
    raise exception 'Ese horario no está disponible. Elige un día y una hora del calendario del prestador';
  end if;
  if exists (select 1 from horas_ocupadas o
              where o.servicio_id = p_servicio and o.inicio < v_inicio + make_interval(mins => v_min) and o.fin > v_inicio) then
    raise exception 'Esa hora ya está tomada. Elige otra del calendario';
  end if;

  perform set_config('walvo.nota', case when v_cargo > 0
    then format('Pago de %s guardado en custodia y cargo de servicio de %s, descontados del saldo en Walvo.',
                formato_clp(v_precio), formato_clp(v_cargo))
    else format('Pago de %s guardado en custodia, descontado del saldo en Walvo.', formato_clp(v_precio)) end
    || case when p_oferta is not null then format(' Precio de la cotización C-%s.', v_cot.numero) else '' end, true);
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash,
                           acepta_antes_de, latitud, longitud, oferta_id)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')), v_acepta, round(p_latitud, 6), round(p_longitud, 6), p_oferta)
  returning id, numero into v_id, v_numero;
  perform set_config('walvo.nota', '', true);

  perform _mover_saldo(v_uid, 'pago_servicio', -v_total, v_id, null,
    case when v_cargo > 0 then format('Pago del pedido R-%s: %s (incluye %s de cargo de servicio)', v_numero, v_serv.nombre, formato_clp(v_cargo))
         else format('Pago del pedido R-%s: %s', v_numero, v_serv.nombre) end);

  insert into codigos_confirmacion (solicitud_id, codigo) values (v_id, v_codigo);
  insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp,
                     cargo_servicio_clp, estado, pagado_en)
  values (v_id, 'saldo_walvo', 'saldo-' || v_id, 'Dinero en cuenta', v_precio,
          round(v_precio * v_prest.comision_pct / 100), round(v_precio * 0.15), v_cargo, 'aprobado', now());

  if p_oferta is not null then
    update cotizacion_ofertas set estado = 'aceptada', actualizado_en = now() where id = p_oferta;
    update cotizacion_ofertas set estado = 'no_elegida', actualizado_en = now()
     where cotizacion_id = v_cot.id and id <> p_oferta and estado = 'enviada';
    update cotizaciones set estado = 'contratada', actualizado_en = now() where id = v_cot.id;
  end if;
  return v_id;
end $$;

revoke execute on function contratar(uuid, integer, text, date, time, text, text, numeric, numeric, uuid) from public, anon;
grant execute on function contratar(uuid, integer, text, date, time, text, text, numeric, numeric, uuid) to authenticated;

-- Si la solicitud de una oferta se cae (el prestador la rechaza, no la acepta a tiempo o el cliente la cancela),
-- la cotización vuelve a quedar abierta con las demás ofertas, mientras no haya vencido.
create function _al_caer_solicitud_cotizada() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cot uuid;
begin
  select cotizacion_id into v_cot from cotizacion_ofertas where id = new.oferta_id;
  update cotizacion_ofertas set estado = 'no_elegida', actualizado_en = now() where id = new.oferta_id and estado = 'aceptada';
  update cotizaciones set estado = 'abierta', actualizado_en = now()
   where id = v_cot and estado = 'contratada' and vence_en > now();
  if found then
    update cotizacion_ofertas set estado = 'enviada', actualizado_en = now()
     where cotizacion_id = v_cot and id <> new.oferta_id and estado = 'no_elegida';
  end if;
  return null;
end $$;
revoke execute on function _al_caer_solicitud_cotizada() from public, anon, authenticated;
create trigger solicitudes_cotizacion_caida after update of estado on solicitudes
  for each row when (new.oferta_id is not null and new.estado in ('rechazado', 'vencido', 'cancelado')
                     and old.estado is distinct from new.estado)
  execute function _al_caer_solicitud_cotizada();

revoke execute on function pedir_cotizacion(uuid, smallint, integer, text, date), cerrar_cotizacion(uuid),
  cotizaciones_para_prestador(), ofertar_cotizacion(uuid, uuid, integer, text), retirar_oferta(uuid) from public, anon;
grant execute on function pedir_cotizacion(uuid, smallint, integer, text, date), cerrar_cotizacion(uuid),
  cotizaciones_para_prestador(), ofertar_cotizacion(uuid, uuid, integer, text), retirar_oferta(uuid) to authenticated;

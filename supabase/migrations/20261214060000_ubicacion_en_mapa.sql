-- Walvo: la dirección del servicio se marca en un mapa, y el prestador ve el punto y la distancia antes de aceptar.
--
-- 1. solicitudes.latitud y solicitudes.longitud: el punto que el cliente marcó en el mapa al contratar (o el que
--    se encontró al buscar la dirección que escribió). Son opcionales para que las reservas antiguas sigan
--    valiendo; si vienen, van las dos y dentro de Chile continental.
--    Quién ve el punto: el mismo RLS de solicitudes. Solo el cliente de la reserva, el prestador (independiente
--    o administrador de la empresa), el técnico asignado y un administrador de Walvo. Las vistas públicas
--    (prestadores_publicos, horas_ocupadas, contrapartes) no lo muestran.
-- 2. prestador_ubicaciones: el punto de partida del prestador (su casa, taller o bodega) y los datos de su
--    vehículo para estimar el combustible del viaje. Solo lo ven y lo cambian ese prestador y un administrador.
--    La distancia y el costo se calculan en el navegador del prestador (costoViaje en js/reglas.js): la base
--    no expone el punto de partida a nadie más.
-- 3. contratar() recibe p_latitud y p_longitud. Es la misma función de 20261214050000_plazo_para_aceptar_antes_del_inicio.sql
--    con esos dos parámetros al final; se borra la versión anterior para que no queden dos con el mismo nombre.

-- 1. Punto del servicio en cada solicitud
create function _coordenadas_en_chile(p_latitud numeric, p_longitud numeric) returns boolean
language sql immutable set search_path = public as $$
  -- Los mismos límites que CHILE en js/reglas.js.
  select p_latitud between -56.0 and -17.4 and p_longitud between -76.0 and -66.0
$$;

alter table solicitudes
  add column latitud  numeric(9,6),
  add column longitud numeric(9,6),
  add constraint solicitudes_punto_en_chile check (
    (latitud is null and longitud is null)
    or (latitud is not null and longitud is not null and _coordenadas_en_chile(latitud, longitud)));

-- Las columnas de solicitudes se leen con permiso columna por columna (20261214000000): hay que sumar las nuevas.
grant select (latitud, longitud) on solicitudes to anon, authenticated;

-- 2. Punto de partida del prestador
create table prestador_ubicaciones (
  prestador_id     uuid primary key references prestadores (id) on delete cascade,
  latitud          numeric(9,6) not null,
  longitud         numeric(9,6) not null,
  referencia       text check (char_length(referencia) <= 200),       -- por ejemplo "Taller, Av. Brasil 100"
  rendimiento_km_l numeric(4,1) check (rendimiento_km_l between 2 and 50),   -- km por litro del vehículo (opcional)
  actualizado_en   timestamptz not null default now(),
  check (_coordenadas_en_chile(latitud, longitud))
);
alter table prestador_ubicaciones enable row level security;
create policy ubicacion_lectura on prestador_ubicaciones for select to authenticated
  using (prestador_id in (select mis_prestadores()) or (select es_admin()));
create policy ubicacion_alta on prestador_ubicaciones for insert to authenticated
  with check (prestador_id in (select mis_prestadores()));
create policy ubicacion_edicion on prestador_ubicaciones for update to authenticated
  using (prestador_id in (select mis_prestadores()))
  with check (prestador_id in (select mis_prestadores()));
create policy ubicacion_borrar on prestador_ubicaciones for delete to authenticated
  using (prestador_id in (select mis_prestadores()));
revoke all on prestador_ubicaciones from anon, authenticated;
grant select, insert, update, delete on prestador_ubicaciones to authenticated;

create function _tocar_ubicacion() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  new.latitud := round(new.latitud, 6);
  new.longitud := round(new.longitud, 6);
  return new;
end $$;
create trigger tocar_ubicacion before insert or update on prestador_ubicaciones
  for each row execute function _tocar_ubicacion();
revoke execute on function _tocar_ubicacion() from public, anon, authenticated;

-- 3. Contratar con el punto del mapa
drop function contratar(uuid, integer, text, date, time, text, text);

create function contratar(p_servicio uuid, p_comuna integer, p_direccion text, p_fecha date, p_hora time,
                          p_indicaciones text default null, p_medio text default 'Dinero en cuenta',
                          p_latitud numeric default null, p_longitud numeric default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := _exigir_sesion();
  v_serv   servicios;
  v_prest  prestadores;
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
  v_total := v_serv.precio_clp + v_cargo;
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
                formato_clp(v_serv.precio_clp), formato_clp(v_cargo))
    else format('Pago de %s guardado en custodia, descontado del saldo en Walvo.', formato_clp(v_serv.precio_clp)) end, true);
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash,
                           acepta_antes_de, latitud, longitud)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')), v_acepta, round(p_latitud, 6), round(p_longitud, 6))
  returning id, numero into v_id, v_numero;
  perform set_config('walvo.nota', '', true);

  perform _mover_saldo(v_uid, 'pago_servicio', -v_total, v_id, null,
    case when v_cargo > 0 then format('Pago del pedido R-%s: %s (incluye %s de cargo de servicio)', v_numero, v_serv.nombre, formato_clp(v_cargo))
         else format('Pago del pedido R-%s: %s', v_numero, v_serv.nombre) end);

  insert into codigos_confirmacion (solicitud_id, codigo) values (v_id, v_codigo);
  insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp,
                     cargo_servicio_clp, estado, pagado_en)
  values (v_id, 'saldo_walvo', 'saldo-' || v_id, 'Dinero en cuenta', v_serv.precio_clp,
          round(v_serv.precio_clp * v_prest.comision_pct / 100), round(v_serv.precio_clp * 0.15), v_cargo, 'aprobado', now());
  return v_id;
end $$;

revoke execute on function contratar(uuid, integer, text, date, time, text, text, numeric, numeric) from public, anon;
grant execute on function contratar(uuid, integer, text, date, time, text, text, numeric, numeric) to authenticated;

-- 4. Datos de demostración: si la base tiene las reservas de ejemplo de supabase/seed.sql (como producción hoy),
--    se les pone el punto en el mapa que tienen en js/data.js, y Brillo Hogar SpA recibe su punto de partida de
--    ejemplo. Solo toca esas filas de ejemplo y solo si todavía no tienen punto. En una base nueva no hace nada:
--    el seed ya trae los puntos.
update solicitudes s set latitud = v.lat, longitud = v.lng
  from (values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', -34.168012, -70.741035),
  ('b4dea557-3cad-4104-8285-1285d57193f3', -34.179204, -70.649118),
  ('3810b713-b894-4838-87a8-616a790e3080', -34.174488, -70.753026),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', -34.066031, -70.729044),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', -33.456102, -70.600417),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', -34.1748, -70.7494),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', -34.1806, -70.6464),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', -34.1668, -70.7494),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', -33.4609, -70.5925),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', -34.1708, -70.7494),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', -34.0607, -70.7214),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', -33.4609, -70.6025)
  ) as v (id, lat, lng)
 where s.id = v.id::uuid and s.latitud is null;

insert into prestador_ubicaciones (prestador_id, latitud, longitud, referencia, rendimiento_km_l)
select p.id, -34.158034, -70.732015, 'Bodega de ejemplo en Rancagua', 9
  from prestadores p
 where p.id = 'fec9c0d3-87e5-478c-820d-cd93d85de877' and p.rut = '77.111.222-3'
on conflict (prestador_id) do nothing;

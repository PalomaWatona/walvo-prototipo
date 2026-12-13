-- Walvo: calendario de disponibilidad de cada servicio y cancelación tardía.
--
-- 1. Cada servicio tiene sus horarios disponibles: días concretos con uno o más rangos de horas
--    (por ejemplo, martes 15 de 09:00 a 13:00 y de 15:00 a 19:00). Los marca el prestador en un
--    calendario al crear o editar el servicio. Solo el prestador aprobado dueño del servicio los
--    cambia (función guardar_horarios); cualquiera los puede leer, también sin iniciar sesión.
-- 2. Horas ocupadas: las que ya tienen una solicitud activa (pagada, aceptada o en curso). Un
--    prestador independiente es una sola persona, así que una reserva le ocupa esa hora en todos
--    sus servicios. En una empresa, con varios técnicos, solo se ocupa el servicio reservado.
--    La vista horas_ocupadas muestra solo el servicio y el rango de horas, sin datos del cliente.
-- 3. contratar() exige que la fecha y la hora caigan dentro de un horario del servicio, que el
--    servicio completo (según su duración) quepa en ese horario y que la hora no esté ocupada.
-- 4. Cancelación tardía (documento 2.0, sección 8.3): si el cliente cancela un servicio ya aceptado
--    con menos de 24 horas de anticipación, se le devuelve la mitad de lo que pagó. La otra mitad
--    se liquida al prestador, descontada la comisión de Walvo. Antes la app no lo dejaba cancelar.
--    Si el prestador todavía no aceptaba, la devolución sigue siendo completa.
-- 5. Datos de ejemplo: solo si la base tiene los servicios de demostración del seed, se les cargan
--    horarios para las próximas 4 semanas y algunas reservas de clientes de demostración, para ver
--    horas y días ocupados. No toca servicios ni cuentas que no sean de demostración.

-- 1. Horarios disponibles
create table servicio_horarios (
  servicio_id uuid references servicios (id) on delete cascade,
  fecha       date not null,          -- día, en hora de Chile continental
  desde       time not null,
  hasta       time not null,
  check (desde < hasta),
  primary key (servicio_id, fecha, desde)
);
create index horarios_fecha_idx on servicio_horarios (fecha);

alter table servicio_horarios enable row level security;
-- Se ven los horarios de los servicios que se ven (la subconsulta aplica la política de servicios).
create policy horarios_lectura on servicio_horarios for select
  using (exists (select 1 from servicios s where s.id = servicio_id));
revoke insert, update, delete on servicio_horarios from anon, authenticated;
grant select on servicio_horarios to anon, authenticated;

-- Lo que se cobró al cliente por cancelar tarde (null si no hubo cargo).
alter table solicitudes add column cargo_cancelacion_clp integer check (cargo_cancelacion_clp >= 0);

-- 2. Horas ocupadas
create view horas_ocupadas with (security_barrier) as
select sv.id as servicio_id, s.inicio_programado as inicio,
       s.inicio_programado + make_interval(mins => coalesce(o.duracion_min, 60)::int) as fin
  from solicitudes s
  join servicios o  on o.id = s.servicio_id
  join servicios sv on sv.id = s.servicio_id
                    or (sv.prestador_id = s.prestador_id
                        and exists (select 1 from independientes i where i.prestador_id = s.prestador_id))
 where s.estado in ('pagado', 'aceptado', 'en_curso')
   and s.inicio_programado + make_interval(mins => coalesce(o.duracion_min, 60)::int) > now();
grant select on horas_ocupadas to anon, authenticated;

-- 3. Guardar los horarios de un servicio: reemplaza los de hoy en adelante; los días pasados quedan como historia.
-- p_horarios: [{"fecha": "2026-12-15", "desde": "09:00", "hasta": "13:00"}, ...]
create function guardar_horarios(p_servicio uuid, p_horarios jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_serv servicios;
  v_hoy  date := (now() at time zone 'America/Santiago')::date;
  v_n    integer;
begin
  perform _exigir_sesion();
  select * into v_serv from servicios where id = p_servicio;
  if not found or not privado.puede_publicar(v_serv.prestador_id, v_serv.categoria_id) then
    raise exception 'Solo el prestador aprobado dueño del servicio puede cambiar sus horarios';
  end if;
  p_horarios := coalesce(p_horarios, '[]');
  if jsonb_typeof(p_horarios) <> 'array' then raise exception 'Los horarios no tienen el formato esperado'; end if;
  if jsonb_array_length(p_horarios) > 1000 then raise exception 'Son demasiados horarios: publica hasta 6 meses'; end if;

  create temp table _h on commit drop as
  select (x ->> 'fecha')::date as fecha, (x ->> 'desde')::time as desde, (x ->> 'hasta')::time as hasta,
         row_number() over () as n
    from jsonb_array_elements(p_horarios) x;
  if exists (select 1 from _h where fecha is null or desde is null or hasta is null) then
    raise exception 'Hay un horario sin fecha u hora';
  end if;
  if exists (select 1 from _h where desde >= hasta) then raise exception 'Cada horario debe terminar después de empezar'; end if;
  if exists (select 1 from _h where fecha < v_hoy) then raise exception 'No se pueden agregar horarios en días que ya pasaron'; end if;
  if exists (select 1 from _h where fecha > v_hoy + 186) then raise exception 'Puedes publicar horarios hasta 6 meses hacia adelante'; end if;
  if exists (select 1 from _h a join _h b on a.fecha = b.fecha and a.n < b.n and a.desde < b.hasta and b.desde < a.hasta) then
    raise exception 'Hay horarios que se cruzan en un mismo día';
  end if;

  delete from servicio_horarios where servicio_id = p_servicio and fecha >= v_hoy;
  insert into servicio_horarios (servicio_id, fecha, desde, hasta)
  select p_servicio, fecha, desde, hasta from _h;
  get diagnostics v_n = row_count;
  drop table _h;
  return v_n;
end $$;
revoke execute on function guardar_horarios(uuid, jsonb) from public, anon;
grant execute on function guardar_horarios(uuid, jsonb) to authenticated;

-- 4. Contratar: igual que antes, más el calendario.
create or replace function contratar(p_servicio uuid, p_comuna integer, p_direccion text, p_fecha date, p_hora time,
                                     p_indicaciones text default null, p_medio text default 'Tarjeta de crédito')
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := _exigir_sesion();
  v_serv   servicios;
  v_prest  prestadores;
  v_inicio timestamptz := (p_fecha + p_hora) at time zone 'America/Santiago';
  v_min    integer;
  v_codigo text := lpad(((get_byte(gen_random_bytes(2), 0) * 256 + get_byte(gen_random_bytes(2), 1)) % 9000 + 1000)::text, 4, '0');
  v_id     uuid;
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
  if v_inicio < now() + interval '2 hours' then raise exception 'Elige una fecha y hora futuras'; end if;
  if p_medio not in ('Tarjeta de crédito', 'Tarjeta de débito', 'Dinero en cuenta') then
    raise exception 'Medio de pago no válido';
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

  perform set_config('walvo.nota', format('Pago de %s guardado en custodia.', formato_clp(v_serv.precio_clp)), true);
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')))
  returning id into v_id;
  perform set_config('walvo.nota', '', true);

  insert into codigos_confirmacion (solicitud_id, codigo) values (v_id, v_codigo);
  insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en)
  values (v_id, 'simulado', 'sim-' || v_id, p_medio, v_serv.precio_clp,
          round(v_serv.precio_clp * v_prest.comision_pct / 100), round(v_serv.precio_clp * 0.15), 'aprobado', now());
  return v_id;
end $$;

-- 5. Cancelar: sin costo hasta 24 horas antes (o si el prestador aún no aceptaba); después, se devuelve la mitad.
create or replace function cancelar_solicitud(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s       solicitudes := _solicitud(p_id);
  v_cargo integer;
  v_com   integer;
begin
  if s.cliente_id is distinct from _exigir_sesion() then raise exception 'Solo el cliente puede cancelar'; end if;
  if s.estado not in ('pagado', 'aceptado') then raise exception 'Este servicio ya no se puede cancelar'; end if;

  if s.estado = 'pagado' or s.inicio_programado >= now() + interval '24 hours' then
    update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado = 'aprobado';
    perform _cambiar_estado(p_id, 'cancelado', 'Se devolvió el pago completo al cliente.');
    return;
  end if;

  if s.inicio_programado <= now() then
    raise exception 'La hora del servicio ya pasó. Si hubo un problema, escríbele a Walvo';
  end if;
  v_cargo := round(s.precio_clp * 0.5);
  select round(v_cargo * p.comision_pct / 100) into v_com from prestadores p where p.id = s.prestador_id;
  update solicitudes set cargo_cancelacion_clp = v_cargo where id = p_id;
  update pagos set estado = 'reembolso_parcial' where solicitud_id = p_id and estado = 'aprobado';
  insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, programada_para)
  values (p_id, s.prestador_id, 'servicio', v_cargo - coalesce(v_com, 0), current_date + 1)
  on conflict (solicitud_id, tipo) do nothing;
  perform _cambiar_estado(p_id, 'cancelado', format(
    'Cancelación con menos de 24 horas de anticipación: se devolvieron %s al cliente y se cobró %s por cancelación tardía.',
    formato_clp(s.precio_clp - v_cargo), formato_clp(v_cargo)));
end $$;


-- 5. Datos de ejemplo. Solo corre si la base tiene los servicios de demostración de supabase/seed.sql
--    (sus id son fijos). Agrega 7 reservas aceptadas de clientes de demostración en los próximos días,
--    para que haya horas ocupadas, y abre horarios para los 17 servicios de demostración en las próximas
--    4 semanas. No toca cuentas, servicios ni solicitudes que no sean de demostración.
do $$
begin
  if not exists (select 1 from servicios where id = '3e073ce7-6874-47cf-8851-e2ac99989e83') then
    return;
  end if;

  if not exists (select 1 from solicitudes where id = 'd96425ab-483d-44d6-8380-996f0fce35c2')
     and (select count(*) from auth.users where id in ('370476a6-1964-4ac1-8c24-93443e063003', '03150e25-8e40-4f7f-8a70-c4dcad1cb173',
          'a4564d89-c59d-469b-8296-35e2f299d393', '8967f063-69b7-487d-8917-82762293100f', '20c87563-ad71-475f-8f59-94f4fdcb67b0',
          '9302b531-d9fe-48f0-806c-5277f16cce1f', 'b5583cb5-3262-4f8c-89f9-5b1db77db49c', 'a3916105-b863-4442-8bc4-52d2bf18729c')) = 8
  then
    -- El historial se carga tal cual, como en seed.sql, así que el trigger que lo escribe se pausa.
    alter table solicitudes disable trigger solicitudes_evento;
    insert into solicitudes (id, cliente_id, servicio_id, tecnico_id, comuna_id, direccion, inicio_programado, estado,
                             codigo_conf_hash, acepta_antes_de, creado_en) values
      ('d96425ab-483d-44d6-8380-996f0fce35c2', '370476a6-1964-4ac1-8c24-93443e063003', 'b72e7c22-968e-470c-89fb-141f551efa72', '8967f063-69b7-487d-8917-82762293100f', 6101, 'Dirección de ejemplo 1', ((current_date + 3 + time '10:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3100', extensions.gen_salt('bf')), ((current_date - 1 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
      ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', 'b72e7c22-968e-470c-89fb-141f551efa72', '8967f063-69b7-487d-8917-82762293100f', 6108, 'Dirección de ejemplo 2', ((current_date + 3 + time '11:30') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3237', extensions.gen_salt('bf')), ((current_date - 1 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
      ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'a4564d89-c59d-469b-8296-35e2f299d393', '8e2094c7-234e-4446-8468-a58bd9ac2cf8', '8967f063-69b7-487d-8917-82762293100f', 6101, 'Dirección de ejemplo 3', ((current_date + 3 + time '15:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3374', extensions.gen_salt('bf')), ((current_date - 1 + time '11:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
      ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'a4564d89-c59d-469b-8296-35e2f299d393', '5e07317b-28df-4a5b-83c9-def75bd488ad', '20c87563-ad71-475f-8f59-94f4fdcb67b0', 13120, 'Dirección de ejemplo 4', ((current_date + 1 + time '11:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3511', extensions.gen_salt('bf')), ((current_date - 1 + time '12:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
      ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', '370476a6-1964-4ac1-8c24-93443e063003', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', '9302b531-d9fe-48f0-806c-5277f16cce1f', 6101, 'Dirección de ejemplo 5', ((current_date + 2 + time '09:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3648', extensions.gen_salt('bf')), ((current_date - 1 + time '13:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
      ('5bd80626-2bb8-493a-895c-9a82869d9690', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', 'b5583cb5-3262-4f8c-89f9-5b1db77db49c', 6106, 'Dirección de ejemplo 6', ((current_date + 2 + time '11:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3785', extensions.gen_salt('bf')), ((current_date - 1 + time '14:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
      ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', '370476a6-1964-4ac1-8c24-93443e063003', 'cd788282-cc36-44d9-8cd3-2e8471b22912', 'a3916105-b863-4442-8bc4-52d2bf18729c', 13120, 'Dirección de ejemplo 7', ((current_date + 4 + time '17:00') at time zone 'America/Santiago'), 'aceptado',
       extensions.crypt('3922', extensions.gen_salt('bf')), ((current_date - 1 + time '15:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '15:00') at time zone 'America/Santiago'));
    insert into codigos_confirmacion (solicitud_id, codigo) values
      ('d96425ab-483d-44d6-8380-996f0fce35c2', '3100'),
      ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', '3237'),
      ('1ced58f5-9332-4898-84a8-26984b0b9ec0', '3374'),
      ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', '3511'),
      ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', '3648'),
      ('5bd80626-2bb8-493a-895c-9a82869d9690', '3785'),
      ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', '3922');
    insert into solicitud_eventos (solicitud_id, de_estado, a_estado, actor_id, nota, creado_en) values
      ('d96425ab-483d-44d6-8380-996f0fce35c2', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
      ('d96425ab-483d-44d6-8380-996f0fce35c2', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
      ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
      ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
      ('1ced58f5-9332-4898-84a8-26984b0b9ec0', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
      ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
      ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
      ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'pagado', 'aceptado', null, 'Técnico asignado: Francisca Leiva.', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
      ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
      ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', 'pagado', 'aceptado', null, 'Técnico asignado: Matías Rojas.', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
      ('5bd80626-2bb8-493a-895c-9a82869d9690', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
      ('5bd80626-2bb8-493a-895c-9a82869d9690', 'pagado', 'aceptado', null, 'Técnico asignado: Felipe Contreras.', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
      ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
      ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', 'pagado', 'aceptado', null, 'Técnico asignado: Tomás Araya.', ((current_date - 1 + time '16:00') at time zone 'America/Santiago'));
    insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en) values
      ('d96425ab-483d-44d6-8380-996f0fce35c2', 'simulado', 'sim-R-1006', 'Tarjeta de crédito', 18000, 2160, 2700, 'aprobado', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
      ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', 'simulado', 'sim-R-1007', 'Tarjeta de crédito', 18000, 2160, 2700, 'aprobado', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
      ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'simulado', 'sim-R-1008', 'Tarjeta de crédito', 24000, 2880, 3600, 'aprobado', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
      ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'simulado', 'sim-R-1009', 'Tarjeta de crédito', 30000, 3600, 4500, 'aprobado', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
      ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', 'simulado', 'sim-R-1010', 'Tarjeta de crédito', 22000, 2640, 3300, 'aprobado', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
      ('5bd80626-2bb8-493a-895c-9a82869d9690', 'simulado', 'sim-R-1011', 'Tarjeta de crédito', 22000, 2640, 3300, 'aprobado', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
      ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', 'simulado', 'sim-R-1012', 'Tarjeta de crédito', 15000, 1800, 2250, 'aprobado', ((current_date - 1 + time '15:00') at time zone 'America/Santiago'));
    alter table solicitudes enable trigger solicitudes_evento;
  end if;

    insert into servicio_horarios (servicio_id, fecha, desde, hasta)
    select v.servicio, d.fecha, (r.x ->> 0)::time, (r.x ->> 1)::time
    from (values
      ('3e073ce7-6874-47cf-8851-e2ac99989e83'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","18:00"]]'::jsonb),
      ('3070d140-e187-448c-8631-1db288ad4fd3'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","18:00"]]'::jsonb),
      ('5b0b9d0e-e399-4533-870a-a02b3af8e882'::uuid, array[1, 2, 3, 4, 5], '[["09:00","13:00"],["15:00","19:00"]]'::jsonb),
      ('7a37aa3b-6155-43dc-84fd-be954295e27f'::uuid, array[1, 3, 5], '[["09:00","17:00"]]'::jsonb),
      ('739e156b-ea43-404d-868e-d8e00f140361'::uuid, array[2, 4, 6], '[["09:00","13:00"]]'::jsonb),
      ('b72e7c22-968e-470c-89fb-141f551efa72'::uuid, array[2, 3, 4, 5, 6], '[["10:00","13:00"],["15:00","18:00"]]'::jsonb),
      ('8e2094c7-234e-4446-8468-a58bd9ac2cf8'::uuid, array[2, 3, 4, 5, 6], '[["10:00","13:00"],["15:00","18:00"]]'::jsonb),
      ('d73bb565-569c-4388-838b-720140efda8b'::uuid, array[1, 2, 3, 4, 5, 6], '[["09:00","14:00"]]'::jsonb),
      ('fd8e20d1-b90b-43d5-874e-b89032b49a21'::uuid, array[1, 2, 3, 4, 5, 6], '[["09:00","14:00"]]'::jsonb),
      ('a466e0a4-990a-4828-8547-66a1213c9077'::uuid, array[1, 2, 3, 4, 5], '[["11:00","19:00"]]'::jsonb),
      ('5e07317b-28df-4a5b-83c9-def75bd488ad'::uuid, array[1, 2, 3, 4, 5], '[["11:00","19:00"]]'::jsonb),
      ('6a9e9d19-6f6f-4b0f-8717-d37f7a7f6d2a'::uuid, array[2, 3, 4, 5, 6, 7], '[["10:00","14:00"],["16:00","20:00"]]'::jsonb),
      ('a12e7f7e-e462-4a37-816f-52d94dba6b39'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","13:00"],["15:00","19:00"]]'::jsonb),
      ('bafca5f5-c0be-445b-8819-b4677a42d2af'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","13:00"],["15:00","19:00"]]'::jsonb),
      ('29a8f5f7-e44a-4cc3-8b81-146d8f2ab36b'::uuid, array[1, 2, 3, 4, 5], '[["09:00","13:00"]]'::jsonb),
      ('7d174d64-bf0e-4385-8c3c-0fae01878abb'::uuid, array[4, 5, 6], '[["08:00","12:00"],["15:00","19:00"]]'::jsonb),
      ('cd788282-cc36-44d9-8cd3-2e8471b22912'::uuid, array[1, 2, 3, 4, 5], '[["16:00","21:00"]]'::jsonb)
    ) as v (servicio, dias, rangos)
    join servicios sv on sv.id = v.servicio
    cross join generate_series(0, 27) as g (n)
    cross join lateral (select (now() at time zone 'America/Santiago')::date + g.n as fecha) as d
    cross join lateral jsonb_array_elements(v.rangos) as r (x)
    where extract(isodow from d.fecha)::int = any (v.dias)
       or exists (select 1 from solicitudes so join servicios s2 on s2.id = so.servicio_id
                  where s2.prestador_id = sv.prestador_id and so.estado in ('pagado', 'aceptado', 'en_curso')
                    and (so.inicio_programado at time zone 'America/Santiago')::date = d.fecha)
    on conflict do nothing;
end $$;

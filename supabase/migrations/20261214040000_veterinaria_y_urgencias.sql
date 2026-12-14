-- Walvo: categoría Veterinaria a domicilio y servicios de urgencia.
--
-- 1. Categoría Veterinaria a domicilio (veterinaria), con sus 5 motivos de reclamo de garantía.
--    Para postular a ella se adjunta el certificado de título de médico veterinario, que el
--    administrador revisa antes de aprobar (documento "titulo" del formulario de postulación).
-- 2. Servicios de urgencia. El prestador marca un servicio como de urgencia (servicios.urgencia),
--    solo en las categorías que lo permiten (categorias.permite_urgencia): Veterinaria a domicilio,
--    Reparaciones del hogar y Automotriz. Un servicio de urgencia:
--      - se contrata desde 30 minutos antes (los demás, desde 2 horas antes);
--      - si se contrata para las próximas 2 horas, el prestador tiene 15 minutos para aceptar
--        (los demás, 24 horas). Si no acepta a tiempo, procesar_vencimientos() devuelve todo al saldo.
--    Los mismos números están en URGENCIA de js/reglas.js (tests/reglas.test.js revisa que calcen).
-- 3. procesar_vencimientos() corre solo cada minuto con pg_cron, si el proyecto lo tiene disponible.
--    Si no se puede activar aquí, se activa en el panel de Supabase (Database > Extensions > pg_cron)
--    y se programa con la línea que está al final de este archivo.
-- 4. Datos de ejemplo: si la base tiene los datos de demostración de supabase/seed.sql, VetMóvil
--    Patitas SpA publica una consulta veterinaria de urgencia con horarios para las próximas 4 semanas.
--
-- Igual que en las migraciones de categorías anteriores, la categoría y los motivos se cargan aquí
-- solo si la base ya tiene categorías (producción). Una base nueva los recibe de supabase/seed.sql.

-- 1. Columnas nuevas
alter table categorias add column permite_urgencia boolean not null default false;
alter table servicios add column urgencia boolean not null default false;

grant insert (urgencia) on servicios to authenticated;
grant update (urgencia) on servicios to authenticated;

-- 2. Categoría Veterinaria a domicilio y qué categorías admiten urgencias
insert into categorias (nombre, slug, descripcion, permite_urgencia)
select 'Veterinaria a domicilio', 'veterinaria', 'Consultas y urgencias veterinarias', true
 where exists (select 1 from categorias where slug = 'aseo')
   and not exists (select 1 from categorias where slug = 'veterinaria');

update categorias set permite_urgencia = true where slug in ('veterinaria', 'reparaciones', 'auto');

insert into motivos_garantia (codigo, categoria_id, orden, texto)
select v.codigo, c.id, v.orden, v.texto
  from (values
  ('veterinaria_incompleto', 'veterinaria', 1, 'No se hizo todo lo que incluía la consulta'),
  ('veterinaria_retraso', 'veterinaria', 2, 'Llegaron con mucho retraso a la hora acordada'),
  ('veterinaria_salud', 'veterinaria', 3, 'Mi mascota quedó con una herida o malestar por la atención'),
  ('veterinaria_medicamento', 'veterinaria', 4, 'Hubo un error en un medicamento, su dosis o un procedimiento'),
  ('veterinaria_documentos', 'veterinaria', 5, 'No me entregaron la receta, el informe o el comprobante')
  ) as v (codigo, slug, orden, texto)
  join categorias c on c.slug = v.slug
on conflict (codigo) do nothing;

-- 3. Un servicio solo se marca de urgencia en una categoría que lo permite (vale también por la API).
create function _validar_urgencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.urgencia and not exists (select 1 from categorias c where c.id = new.categoria_id and c.permite_urgencia) then
    raise exception 'Esta categoría no admite servicios de urgencia';
  end if;
  return new;
end $$;
create trigger validar_urgencia before insert or update of urgencia, categoria_id on servicios
  for each row execute function _validar_urgencia();

-- 4. Postulación: se puede adjuntar el título profesional (titulo-<marca>.<ext>).
drop policy "postulaciones: adjuntar documentos" on storage.objects;
create policy "postulaciones: adjuntar documentos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'postulaciones'
              and name ~ '^[0-9a-f-]{36}/(cedula|selfie|antecedentes|empresa|titulo)-[0-9]+\.[a-z0-9]{1,5}$'
              and privado.puede_adjuntar((storage.foldername(name))[1]));

-- 5. Contratar: anticipación y plazo para aceptar de los servicios de urgencia.
--    Es la misma función de 20261214020100_cargo_de_servicio_y_referidos.sql con esos dos cambios.
create or replace function contratar(p_servicio uuid, p_comuna integer, p_direccion text, p_fecha date, p_hora time,
                                     p_indicaciones text default null, p_medio text default 'Dinero en cuenta')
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
  -- Urgencia: desde 30 minutos antes. Los demás servicios, desde 2 horas antes.
  v_antes := case when v_serv.urgencia then interval '30 minutes' else interval '2 hours' end;
  if v_inicio < now() + v_antes then raise exception 'Elige una fecha y hora futuras'; end if;
  -- Urgencia para las próximas 2 horas: 15 minutos para aceptar. Si no, el trigger pone las 24 horas de siempre.
  if v_serv.urgencia and v_inicio < now() + interval '2 hours' then v_acepta := now() + interval '15 minutes'; end if;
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
                           acepta_antes_de)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')), v_acepta)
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

-- 6. Vencimientos: el texto dice cuánto plazo tenía el prestador (15 minutos en una urgencia, 24 horas en lo demás).
--    Es la misma función de 20261214020100_cargo_de_servicio_y_referidos.sql con ese cambio.
create or replace function procesar_vencimientos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_plazo text;
  v_vencidas integer := 0;
  v_cerradas integer := 0;
begin
  if auth.uid() is not null and not es_admin() then raise exception 'Solo un administrador de Walvo'; end if;

  for r in select id, precio_clp, acepta_antes_de, creado_en from solicitudes
            where estado = 'pagado' and acepta_antes_de < now() for update loop
    v_plazo := case when r.acepta_antes_de <= r.creado_en + interval '1 hour' then '15 minutos' else '24 horas' end;
    update pagos set estado = 'reembolsado' where solicitud_id = r.id and estado = 'aprobado';
    perform _cambiar_estado(r.id, 'vencido', case when _devolver_al_saldo(r.id, r.precio_clp + _cargo_servicio_de(r.id),
        'Devolución: nadie aceptó en ' || v_plazo)
      then 'Nadie aceptó en ' || v_plazo || ': se devolvió el pago completo al saldo en Walvo del cliente.'
      else 'Nadie aceptó en ' || v_plazo || ': se devolvió el pago completo al cliente.' end);
    v_vencidas := v_vencidas + 1;
  end loop;

  for r in select s.id, s.prestador_id, g.monto_retenido
             from solicitudes s join garantias g on g.solicitud_id = s.id
            where s.estado = 'garantia_vigente' and g.estado = 'vigente' and g.vence_en < now()
              for update of s loop
    update garantias set estado = 'liberada' where solicitud_id = r.id;
    insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, programada_para)
    values (r.id, r.prestador_id, 'garantia', r.monto_retenido, current_date + 1)
    on conflict (solicitud_id, tipo) do nothing;
    perform _cambiar_estado(r.id, 'cerrado', 'Sin reclamos: la garantía retenida se pagó al prestador.');
    v_cerradas := v_cerradas + 1;
  end loop;

  return jsonb_build_object('vencidas', v_vencidas, 'cerradas', v_cerradas);
end $$;

-- 6b. Aceptar: el aviso de plazo vencido ya no dice "24 horas", porque una urgencia tiene 15 minutos.
--     Es la misma función de 20261213120200_procesos.sql con ese cambio.
create or replace function aceptar_solicitud(p_id uuid, p_tecnico uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
  v_tec uuid := p_tecnico;
  v_nombre text;
begin
  perform _exigir_sesion();
  if s.prestador_id not in (select mis_prestadores()) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'pagado' then raise exception 'Esta solicitud ya fue respondida'; end if;
  if s.acepta_antes_de < now() then raise exception 'Se acabó el plazo para aceptar esta solicitud'; end if;
  if exists (select 1 from independientes i where i.prestador_id = s.prestador_id) then
    select usuario_id into v_tec from independientes where prestador_id = s.prestador_id;
  elsif v_tec is null or not exists (select 1 from empresa_miembros m
                                      where m.empresa_id = s.prestador_id and m.usuario_id = v_tec and m.activo) then
    raise exception 'Elige un técnico de tu equipo';
  end if;
  select nombre into v_nombre from usuarios where id = v_tec;
  update solicitudes set tecnico_id = v_tec where id = p_id;
  perform _cambiar_estado(p_id, 'aceptado', format('Técnico asignado: %s.', v_nombre));
end $$;

-- 7. Datos de ejemplo: consulta veterinaria de urgencia de VetMóvil Patitas SpA (id fijos de supabase/seed.sql).
do $$
declare v_cat smallint;
begin
  if not exists (select 1 from prestadores where id = '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6')
     or exists (select 1 from servicios where id = '34834f0b-a5bd-4fe7-8f1f-6ff953027a91') then
    return;
  end if;
  select id into v_cat from categorias where slug = 'veterinaria';
  if v_cat is null then return; end if;
  insert into prestador_categorias (prestador_id, categoria_id)
  values ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', v_cat) on conflict do nothing;
  insert into servicios (id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, urgencia)
  values ('34834f0b-a5bd-4fe7-8f1f-6ff953027a91', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', v_cat,
          'Consulta veterinaria de urgencia a domicilio',
          E'Examen clínico completo\nPrimeros auxilios y tratamiento inicial\nReceta e informe por escrito\nDerivación a clínica si hace falta',
          35000, 'servicio', 60, true);
  insert into servicio_horarios (servicio_id, fecha, desde, hasta)
  select '34834f0b-a5bd-4fe7-8f1f-6ff953027a91', (now() at time zone 'America/Santiago')::date + g.n, time '08:00', time '22:00'
    from generate_series(0, 27) as g (n);
end $$;

-- 8. procesar_vencimientos() cada minuto con pg_cron. Si el proyecto no lo permite desde aquí, la
--    migración sigue igual y pg_cron se activa a mano (ver arriba). Para programarlo a mano:
--    select cron.schedule('vencimientos', '* * * * *', 'select public.procesar_vencimientos()');
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: procesar_vencimientos() se corre desde el panel del administrador';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('vencimientos', '* * * * *', 'select public.procesar_vencimientos()');
  exception when others then
    raise notice 'No se pudo activar pg_cron desde la migración: %', sqlerrm;
  end;
end $$;

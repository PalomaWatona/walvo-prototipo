-- Plazo para aceptar: termina antes de la hora del servicio.
--
-- Hasta ahora el prestador tenía 24 horas para aceptar (15 minutos en una urgencia para las próximas
-- 2 horas), aunque el servicio empezara antes. Desde esta migración:
--   - el plazo termina 30 minutos antes de la hora del servicio, si eso pasa primero;
--   - nunca dura menos de 15 minutos.
-- Si nadie acepta a tiempo, procesar_vencimientos() devuelve todo al saldo, como antes.
-- Las solicitudes que ya estaban pagadas conservan su plazo.
-- Debe calzar con REGLAS.aceptaAntesDe en js/reglas.js (lo revisa tests/reglas.test.js).

-- 1. Contratar: calcula el plazo para aceptar de todas las solicitudes.
--    Es la misma función de 20261214040000_veterinaria_y_urgencias.sql con ese cambio.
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

-- 2. Vencimientos: el texto dice el plazo que tuvo el prestador, que ahora puede ser cualquier duración.
--    Es la misma función de 20261214040000_veterinaria_y_urgencias.sql con ese cambio.
create or replace function procesar_vencimientos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_plazo text;
  v_min integer;
  v_vencidas integer := 0;
  v_cerradas integer := 0;
begin
  if auth.uid() is not null and not es_admin() then raise exception 'Solo un administrador de Walvo'; end if;

  for r in select id, precio_clp, acepta_antes_de, creado_en from solicitudes
            where estado = 'pagado' and acepta_antes_de < now() for update loop
    -- Cuánto plazo tuvo el prestador: "15 minutos", "1 hora y 30 minutos", "24 horas"...
    v_min := round(extract(epoch from r.acepta_antes_de - r.creado_en) / 60)::integer;
    v_plazo := case when v_min < 60 then v_min || ' minutos'
                    else (v_min / 60) || case when v_min / 60 = 1 then ' hora' else ' horas' end
                         || case when v_min % 60 > 0 then ' y ' || (v_min % 60) || ' minutos' else '' end end;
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

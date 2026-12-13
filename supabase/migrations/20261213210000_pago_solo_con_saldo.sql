-- Pago solo con el saldo en Walvo (pedido de Martín, 13-12-2026).
--
-- 1. contratar() ya no acepta tarjeta de crédito ni de débito: el único medio es "Dinero en cuenta", que descuenta
--    el precio del saldo en el mismo paso. Cualquier otro medio responde con un error, aunque llegue por la API.
-- 2. El mensaje de saldo insuficiente ya no ofrece "otro medio de pago".
--
-- No cambia: las recargas (transferencia y Webpay), las devoluciones y los pagos con tarjeta ya hechos, que siguen
-- en la tabla pagos como historial. Si se cancela uno de esos servicios, su devolución va por la pasarela como antes
-- (_devolver_al_saldo responde false porque no hay movimiento de saldo).

-- 1. Mensaje de saldo insuficiente (lo usa contratar al descontar y cualquier otro cargo al saldo).
create or replace function _mover_saldo(p_usuario uuid, p_tipo tipo_movimiento_saldo, p_monto integer,
                             p_solicitud uuid default null, p_recarga uuid default null, p_nota text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_saldo integer;
begin
  perform pg_advisory_xact_lock(hashtext('saldo:' || p_usuario::text));
  v_saldo := _saldo(p_usuario);
  if v_saldo + p_monto < 0 then
    raise exception 'Tu saldo en Walvo (%) no alcanza para pagar %. Recarga tu saldo para contratar este servicio.',
      formato_clp(v_saldo), formato_clp(-p_monto);
  end if;
  insert into movimientos_saldo (usuario_id, tipo, monto_clp, saldo_despues, solicitud_id, recarga_id, nota)
  values (p_usuario, p_tipo, p_monto, v_saldo + p_monto, p_solicitud, p_recarga, p_nota);
  return v_saldo + p_monto;
end $$;

-- 2. Contratar: solo con saldo.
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
  if v_inicio < now() + interval '2 hours' then raise exception 'Elige una fecha y hora futuras'; end if;
  if p_medio is distinct from 'Dinero en cuenta' then
    raise exception 'Los servicios se pagan solo con tu saldo en Walvo. Recarga tu saldo por transferencia o con Webpay.';
  end if;
  -- Aviso temprano, antes de tomar la hora. El descuento de abajo vuelve a revisar con el candado puesto.
  if _saldo(v_uid) < v_serv.precio_clp then
    raise exception 'Tu saldo en Walvo (%) no alcanza para pagar %. Recarga tu saldo para contratar este servicio.',
      formato_clp(_saldo(v_uid)), formato_clp(v_serv.precio_clp);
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

  perform set_config('walvo.nota', format('Pago de %s guardado en custodia, descontado del saldo en Walvo.',
    formato_clp(v_serv.precio_clp)), true);
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')))
  returning id, numero into v_id, v_numero;
  perform set_config('walvo.nota', '', true);

  perform _mover_saldo(v_uid, 'pago_servicio', -v_serv.precio_clp, v_id, null,
    format('Pago del pedido R-%s: %s', v_numero, v_serv.nombre));

  insert into codigos_confirmacion (solicitud_id, codigo) values (v_id, v_codigo);
  insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en)
  values (v_id, 'saldo_walvo', 'saldo-' || v_id, 'Dinero en cuenta', v_serv.precio_clp,
          round(v_serv.precio_clp * v_prest.comision_pct / 100), round(v_serv.precio_clp * 0.15), 'aprobado', now());
  return v_id;
end $$;

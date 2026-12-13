-- Walvo: garantía de 7 días y saldo disponible en Walvo, según docs/terminos-y-condiciones.md
-- (secciones 9.1, 10.4, 11 y 16).
--
-- 1. La garantía nueva dura 7 días desde que el prestador ingresa el código del cliente (antes eran 14).
--    Las garantías que ya estaban vigentes al aplicar esta migración conservan su fecha de término:
--    el cliente ya tenía esa cobertura y no se le acorta.
-- 2. Cada cliente tiene un saldo en Walvo, que se lleva como una lista de movimientos (movimientos_saldo).
--    El saldo nunca queda bajo cero y cada movimiento guarda el saldo que dejó.
-- 3. Entra saldo por:
--    - una recarga por transferencia, que un administrador confirma al ver el dinero en la cuenta de Walvo;
--    - una recarga con Webpay Plus de Transbank (Edge Function recarga-webpay);
--    - el abono de la Garantía Walvo, cuando el prestador no soluciona el reclamo (sección 11.5 b);
--    - la devolución de un servicio que se pagó con saldo (sección 10.4).
-- 4. Sale saldo al pagar un servicio con "Dinero en cuenta".
--
-- Los pagos con "Dinero en cuenta" anteriores a esta migración no descontaron saldo (el saldo no existía),
-- así que si se devuelven no abonan saldo: siguen el camino de siempre. Así nadie recibe dinero que no pagó.

-- 1. Tipos
create type tipo_movimiento_saldo as enum ('recarga', 'pago_servicio', 'devolucion', 'abono_garantia');
create type medio_recarga         as enum ('transferencia', 'webpay');
create type estado_recarga        as enum ('pendiente', 'aprobada', 'rechazada', 'anulada');

-- 2. Recargas: cada intento de cargar dinero al saldo.
create table recargas (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references usuarios (id) on delete cascade,
  medio          medio_recarga not null,
  monto_clp      integer not null check (monto_clp between 1000 and 1000000),
  estado         estado_recarga not null default 'pendiente',
  referencia     text,                     -- transferencia: lo que el cliente escribe para identificarla
  orden_compra   text unique,              -- Webpay: buy_order (26 caracteres como máximo)
  token_pasarela text unique,              -- Webpay: token de la transacción
  volver         text,                     -- Webpay: página del sitio a la que vuelve la persona
  autorizacion   text,                     -- Webpay: código de autorización
  detalle        text,                     -- resultado o motivo de rechazo, para mostrar
  creado_en      timestamptz not null default now(),
  resuelta_en    timestamptz,
  resuelta_por   uuid references usuarios (id),
  check (medio = 'webpay' or orden_compra is null)
);
create index recargas_usuario_idx   on recargas (usuario_id, creado_en desc);
create index recargas_pendientes_idx on recargas (creado_en) where estado = 'pendiente';

-- 3. Movimientos del saldo. monto_clp es positivo si entra y negativo si sale.
create table movimientos_saldo (
  id            bigint generated always as identity primary key,
  usuario_id    uuid not null references usuarios (id) on delete cascade,
  tipo          tipo_movimiento_saldo not null,
  monto_clp     integer not null check (monto_clp <> 0),
  saldo_despues integer not null check (saldo_despues >= 0),
  solicitud_id  uuid references solicitudes (id),
  recarga_id    uuid unique references recargas (id),
  nota          text,
  creado_en     timestamptz not null default now(),
  check ((tipo = 'pago_servicio') = (monto_clp < 0)),
  check ((tipo = 'recarga') = (recarga_id is not null)),
  check (tipo = 'recarga' or solicitud_id is not null)
);
create index mov_saldo_usuario_idx on movimientos_saldo (usuario_id, id desc);
-- Un pago, una devolución y un abono de garantía como máximo por servicio: un doble clic no paga ni abona dos veces.
create unique index mov_saldo_solicitud_tipo_idx on movimientos_saldo (solicitud_id, tipo) where solicitud_id is not null;

alter table recargas          enable row level security;
alter table movimientos_saldo enable row level security;
create policy recargas_lectura on recargas for select to authenticated
  using (usuario_id = (select auth.uid()) or (select es_admin()));
create policy movimientos_lectura on movimientos_saldo for select to authenticated
  using (usuario_id = (select auth.uid()) or (select es_admin()));
-- Solo se lee desde la API. Todo cambio pasa por las funciones de abajo.
revoke all on recargas, movimientos_saldo from anon, authenticated;
grant select on recargas, movimientos_saldo to authenticated;
-- La Edge Function guarda el token de Webpay con la clave de servicio.
grant select, update on recargas to service_role;
grant select on movimientos_saldo to service_role;

-- 4. Funciones internas del saldo
create function _saldo(p_usuario uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select m.saldo_despues from movimientos_saldo m where m.usuario_id = p_usuario order by m.id desc limit 1), 0)
$$;

-- Único lugar que escribe movimientos. El candado por usuario evita que dos pagos al mismo tiempo gasten el mismo saldo.
create function _mover_saldo(p_usuario uuid, p_tipo tipo_movimiento_saldo, p_monto integer,
                             p_solicitud uuid default null, p_recarga uuid default null, p_nota text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_saldo integer;
begin
  perform pg_advisory_xact_lock(hashtext('saldo:' || p_usuario::text));
  v_saldo := _saldo(p_usuario);
  if v_saldo + p_monto < 0 then
    raise exception 'Tu saldo en Walvo (%) no alcanza para pagar %. Recarga tu saldo o elige otro medio de pago.',
      formato_clp(v_saldo), formato_clp(-p_monto);
  end if;
  insert into movimientos_saldo (usuario_id, tipo, monto_clp, saldo_despues, solicitud_id, recarga_id, nota)
  values (p_usuario, p_tipo, p_monto, v_saldo + p_monto, p_solicitud, p_recarga, p_nota);
  return v_saldo + p_monto;
end $$;

-- Devuelve al saldo del cliente un pago que se hizo con saldo. Si el servicio no se pagó con saldo
-- (tarjeta o un pago anterior al saldo), no hace nada y responde false: esa devolución va por la pasarela.
create function _devolver_al_saldo(p_solicitud uuid, p_monto integer, p_nota text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_cliente uuid;
begin
  select m.usuario_id into v_cliente from movimientos_saldo m
   where m.solicitud_id = p_solicitud and m.tipo = 'pago_servicio';
  if not found or coalesce(p_monto, 0) <= 0 then return false; end if;
  perform _mover_saldo(v_cliente, 'devolucion', p_monto, p_solicitud, null, p_nota);
  return true;
end $$;

-- Saldo de la persona que tiene la sesión iniciada.
create function mi_saldo() returns integer
language sql stable security definer set search_path = public as $$
  select _saldo((select auth.uid()))
$$;

-- 5. Contratar: igual que antes; con "Dinero en cuenta" el precio se descuenta del saldo en el mismo paso.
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
  v_saldo  boolean := p_medio = 'Dinero en cuenta';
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
  if p_medio not in ('Tarjeta de crédito', 'Tarjeta de débito', 'Dinero en cuenta') then
    raise exception 'Medio de pago no válido';
  end if;
  -- Aviso temprano, antes de tomar la hora. El descuento de abajo vuelve a revisar con el candado puesto.
  if v_saldo and _saldo(v_uid) < v_serv.precio_clp then
    raise exception 'Tu saldo en Walvo (%) no alcanza para pagar %. Recarga tu saldo o elige otro medio de pago.',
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

  perform set_config('walvo.nota', format('Pago de %s guardado en custodia%s.', formato_clp(v_serv.precio_clp),
    case when v_saldo then ', descontado del saldo en Walvo' else '' end), true);
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')))
  returning id, numero into v_id, v_numero;
  perform set_config('walvo.nota', '', true);

  if v_saldo then
    perform _mover_saldo(v_uid, 'pago_servicio', -v_serv.precio_clp, v_id, null,
      format('Pago del pedido R-%s: %s', v_numero, v_serv.nombre));
  end if;

  insert into codigos_confirmacion (solicitud_id, codigo) values (v_id, v_codigo);
  insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en)
  values (v_id, case when v_saldo then 'saldo_walvo' else 'simulado' end,
          case when v_saldo then 'saldo-' else 'sim-' end || v_id, p_medio, v_serv.precio_clp,
          round(v_serv.precio_clp * v_prest.comision_pct / 100), round(v_serv.precio_clp * 0.15), 'aprobado', now());
  return v_id;
end $$;

-- 6. Devoluciones: si el servicio se pagó con saldo, vuelven al saldo al instante (sección 10.4).
create or replace function cancelar_solicitud(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s       solicitudes := _solicitud(p_id);
  v_cargo integer;
  v_com   integer;
  v_saldo boolean;
begin
  if s.cliente_id is distinct from _exigir_sesion() then raise exception 'Solo el cliente puede cancelar'; end if;
  if s.estado not in ('pagado', 'aceptado') then raise exception 'Este servicio ya no se puede cancelar'; end if;

  if s.estado = 'pagado' or s.inicio_programado >= now() + interval '24 hours' then
    update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado = 'aprobado';
    v_saldo := _devolver_al_saldo(p_id, s.precio_clp, 'Devolución por cancelación');
    perform _cambiar_estado(p_id, 'cancelado', case when v_saldo
      then 'Se devolvió el pago completo al saldo en Walvo del cliente.' else 'Se devolvió el pago completo al cliente.' end);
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
  v_saldo := _devolver_al_saldo(p_id, s.precio_clp - v_cargo, 'Devolución por cancelación tardía');
  perform _cambiar_estado(p_id, 'cancelado', format(
    'Cancelación con menos de 24 horas de anticipación: se devolvieron %s %s y se cobró %s por cancelación tardía.',
    formato_clp(s.precio_clp - v_cargo), case when v_saldo then 'al saldo en Walvo del cliente' else 'al cliente' end,
    formato_clp(v_cargo)));
end $$;

create or replace function rechazar_solicitud(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes := _solicitud(p_id);
begin
  perform _exigir_sesion();
  if s.prestador_id not in (select mis_prestadores()) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'pagado' then raise exception 'Esta solicitud ya fue respondida'; end if;
  update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado = 'aprobado';
  perform _cambiar_estado(p_id, 'rechazado', case when _devolver_al_saldo(p_id, s.precio_clp, 'Devolución: el prestador rechazó la solicitud')
    then 'Se devolvió el pago completo al saldo en Walvo del cliente.' else 'Se devolvió el pago completo al cliente.' end);
end $$;

-- 7. Garantía de 7 días.
create or replace function confirmar_codigo(p_id uuid, p_codigo text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare
  s solicitudes := _solicitud(p_id);
  v_pago pagos;
begin
  perform _exigir_sesion();
  if not _es_del_prestador(s) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'en_curso' then raise exception 'El servicio no está en curso'; end if;
  if s.intentos_codigo >= 5 then raise exception 'Demasiados intentos. Walvo revisará este servicio'; end if;
  if s.codigo_conf_hash is null or crypt(coalesce(p_codigo, ''), s.codigo_conf_hash) <> s.codigo_conf_hash then
    update solicitudes set intentos_codigo = intentos_codigo + 1 where id = p_id;
    return false;
  end if;

  select * into v_pago from pagos where solicitud_id = p_id and estado = 'aprobado' order by pagado_en desc limit 1;
  perform _cambiar_estado(p_id, 'confirmado', 'Código de confirmación validado.');
  insert into garantias (solicitud_id, vence_en, monto_retenido)
  values (p_id, now() + interval '7 days', coalesce(v_pago.retencion_clp, round(s.precio_clp * 0.15)));
  insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, programada_para)
  values (p_id, s.prestador_id, 'servicio',
          s.precio_clp - coalesce(v_pago.comision_clp, round(s.precio_clp * 0.12)) - coalesce(v_pago.retencion_clp, round(s.precio_clp * 0.15)),
          current_date + 1);
  perform _cambiar_estado(p_id, 'garantia_vigente', 'Pago al prestador y garantía retenida por 7 días.');
  return true;
end $$;

-- 8. Resolver un reclamo de garantía (sección 11.5):
--    'repetir': el mismo prestador corrige sin cobrar mano de obra.
--    'parcial': el prestador no lo solucionó; la retención se abona al saldo en Walvo de quien reclamó
--               y el prestador pierde el derecho a recibirla.
--    'total':   devolución de todo lo pagado, al mismo medio de pago (al saldo si se pagó con saldo).
create or replace function resolver_reclamo(p_id uuid, p_resultado text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
  v_ret integer;
  v_reclamante uuid;
  v_texto text;
begin
  perform _exigir_sesion();
  if not es_admin() then raise exception 'Solo un administrador de Walvo resuelve reclamos'; end if;
  if s.estado <> 'en_disputa' then raise exception 'Este servicio no tiene un reclamo abierto'; end if;
  select monto_retenido into v_ret from garantias where solicitud_id = p_id;
  select r.autor_id into v_reclamante from reportes r
   where r.solicitud_id = p_id and r.tipo = 'reclamo_garantia' and r.estado in ('abierto', 'en_revision')
   order by r.creado_en desc limit 1;

  if p_resultado = 'repetir' then
    v_texto := 'El mismo prestador repite el servicio sin cobrar mano de obra.';
    update garantias set estado = 'vigente', resolucion = v_texto where solicitud_id = p_id;
    perform _cambiar_estado(p_id, 'garantia_vigente', v_texto);
  elsif p_resultado = 'parcial' then
    v_texto := format('El prestador no solucionó el problema: se abonaron %s de la garantía al saldo en Walvo del cliente.',
      formato_clp(v_ret));
    perform _mover_saldo(coalesce(v_reclamante, s.cliente_id), 'abono_garantia', v_ret, p_id, null,
      format('Abono de la Garantía Walvo del pedido R-%s', s.numero));
    update garantias set estado = 'ejecutada', resolucion = v_texto where solicitud_id = p_id;
    perform _cambiar_estado(p_id, 'cerrado', v_texto);
  elsif p_resultado = 'total' then
    update garantias set estado = 'ejecutada' where solicitud_id = p_id;
    update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado in ('aprobado', 'reembolso_parcial');
    v_texto := case when _devolver_al_saldo(p_id, s.precio_clp, format('Devolución total del pedido R-%s', s.numero))
      then 'Se devolvió todo al saldo en Walvo del cliente y se descuenta al prestador.'
      else 'Se devolvió todo al cliente y se descuenta al prestador.' end;
    update garantias set resolucion = v_texto where solicitud_id = p_id;
    perform _cambiar_estado(p_id, 'reembolsado', v_texto);
  else
    raise exception 'Resultado no válido: usa repetir, parcial o total';
  end if;

  update reportes set estado = 'resuelto', resuelto_por = auth.uid(), resolucion = v_texto
   where solicitud_id = p_id and estado in ('abierto', 'en_revision');
end $$;

-- 9. Vencimientos: igual que antes, con la devolución al saldo cuando corresponde.
create or replace function procesar_vencimientos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_vencidas integer := 0;
  v_cerradas integer := 0;
begin
  if auth.uid() is not null and not es_admin() then raise exception 'Solo un administrador de Walvo'; end if;

  for r in select id, precio_clp from solicitudes where estado = 'pagado' and acepta_antes_de < now() for update loop
    update pagos set estado = 'reembolsado' where solicitud_id = r.id and estado = 'aprobado';
    perform _cambiar_estado(r.id, 'vencido', case when _devolver_al_saldo(r.id, r.precio_clp, 'Devolución: nadie aceptó en 24 horas')
      then 'Nadie aceptó en 24 horas: se devolvió el pago completo al saldo en Walvo del cliente.'
      else 'Nadie aceptó en 24 horas: se devolvió el pago completo al cliente.' end);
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

-- 10. Recarga por transferencia: el cliente avisa cuánto transfirió y un administrador la confirma.
create function solicitar_recarga_transferencia(p_monto integer, p_referencia text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _exigir_sesion();
  v_id  uuid;
begin
  if p_monto is null or p_monto < 1000 or p_monto > 1000000 then
    raise exception 'La recarga debe ser de $1.000 a $1.000.000';
  end if;
  if coalesce(trim(p_referencia), '') = '' then
    raise exception 'Escribe el nombre del titular de la cuenta desde la que transfieres, para identificar tu transferencia';
  end if;
  if (select count(*) from recargas where usuario_id = v_uid and estado = 'pendiente' and medio = 'transferencia') >= 3 then
    raise exception 'Ya tienes 3 transferencias por confirmar. Espera a que las revisemos antes de avisar otra';
  end if;
  insert into recargas (usuario_id, medio, monto_clp, referencia)
  values (v_uid, 'transferencia', p_monto, left(trim(p_referencia), 200))
  returning id into v_id;
  return v_id;
end $$;

-- El administrador confirma (al ver el dinero en la cuenta de Walvo) o rechaza una transferencia avisada.
create function revisar_recarga(p_id uuid, p_aprobar boolean, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r recargas;
begin
  perform _exigir_sesion();
  if not es_admin() then raise exception 'Solo un administrador de Walvo confirma transferencias'; end if;
  select * into r from recargas where id = p_id for update;
  if not found or r.medio <> 'transferencia' then raise exception 'No encontramos esa transferencia'; end if;
  if r.estado <> 'pendiente' then raise exception 'Esta transferencia ya fue revisada'; end if;
  update recargas set estado = case when p_aprobar then 'aprobada' else 'rechazada' end::estado_recarga,
         detalle = nullif(trim(p_nota), ''), resuelta_en = now(), resuelta_por = auth.uid()
   where id = p_id;
  if p_aprobar then
    perform _mover_saldo(r.usuario_id, 'recarga', r.monto_clp, null, p_id, 'Recarga por transferencia');
  end if;
end $$;

-- 11. Recarga con Webpay Plus. Las llama solo la Edge Function recarga-webpay, con la clave de servicio.
create function iniciar_recarga_webpay(p_usuario uuid, p_monto integer, p_volver text) returns recargas
language plpgsql security definer set search_path = public as $$
declare r recargas;
begin
  if p_monto is null or p_monto < 1000 or p_monto > 1000000 then
    raise exception 'La recarga debe ser de $1.000 a $1.000.000';
  end if;
  if not exists (select 1 from usuarios where id = p_usuario) then raise exception 'Cuenta no encontrada'; end if;
  insert into recargas (usuario_id, medio, monto_clp, volver)
  values (p_usuario, 'webpay', p_monto, p_volver)
  returning * into r;
  -- buy_order de Transbank: hasta 26 caracteres. "WR" y 20 caracteres hexadecimales del id.
  update recargas set orden_compra = 'WR' || left(replace(r.id::text, '-', ''), 20) where id = r.id returning * into r;
  return r;
end $$;

-- Resultado de Webpay. Idempotente: si la recarga ya no está pendiente, no hace nada y la devuelve tal cual.
-- p_estado: 'aprobada', 'rechazada' o 'anulada'. Solo abona si Transbank autorizó el mismo monto que se pidió.
create function cerrar_recarga_webpay(p_orden text, p_estado text, p_monto integer default null,
                                      p_autorizacion text default null, p_detalle text default null) returns recargas
language plpgsql security definer set search_path = public as $$
declare r recargas;
begin
  select * into r from recargas where orden_compra = p_orden and medio = 'webpay' for update;
  if not found then raise exception 'No encontramos esa recarga'; end if;
  if r.estado <> 'pendiente' then return r; end if;
  if p_estado = 'aprobada' and p_monto is distinct from r.monto_clp then
    p_estado := 'rechazada';
    p_detalle := format('Transbank informó un monto (%s) distinto del pedido (%s). Revisar a mano.',
      coalesce(formato_clp(p_monto), 'sin monto'), formato_clp(r.monto_clp));
  end if;
  if p_estado not in ('aprobada', 'rechazada', 'anulada') then raise exception 'Estado no válido'; end if;
  update recargas set estado = p_estado::estado_recarga, autorizacion = p_autorizacion, detalle = p_detalle, resuelta_en = now()
   where id = r.id returning * into r;
  if p_estado = 'aprobada' then
    perform _mover_saldo(r.usuario_id, 'recarga', r.monto_clp, null, r.id, 'Recarga con Webpay');
  end if;
  return r;
end $$;

-- 12. Permisos
revoke execute on function _saldo(uuid), _mover_saldo(uuid, tipo_movimiento_saldo, integer, uuid, uuid, text),
  _devolver_al_saldo(uuid, integer, text) from public, anon, authenticated, service_role;
revoke execute on function mi_saldo(), solicitar_recarga_transferencia(integer, text), revisar_recarga(uuid, boolean, text)
  from public, anon;
grant execute on function mi_saldo(), solicitar_recarga_transferencia(integer, text), revisar_recarga(uuid, boolean, text)
  to authenticated;
revoke execute on function iniciar_recarga_webpay(uuid, integer, text), cerrar_recarga_webpay(text, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function iniciar_recarga_webpay(uuid, integer, text), cerrar_recarga_webpay(text, text, integer, text, text)
  to service_role;
-- Las funciones redefinidas con "create or replace" conservan sus permisos anteriores.

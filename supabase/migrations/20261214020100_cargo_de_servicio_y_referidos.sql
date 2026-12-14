-- Más ingreso por pedido y clientes nuevos por recomendación (pedido de Martín, 14-12-2026): cargo de servicio y referidos.
--
-- La comisión de Walvo al prestador sigue en 12 %: no cambia aquí.
--
-- 1. Cargo de servicio: un monto fijo por pedido que paga el cliente, aparte del precio. No se descuenta al
--    prestador. Se cobra del saldo junto con el precio y se devuelve junto con él cuando se devuelve todo
--    (cancelación sin costo, rechazo, nadie aceptó, devolución total por garantía). En una cancelación tardía
--    Walvo lo conserva.
-- 2. Programa de referidos: cada cliente tiene un código. Quien llega con un código, al crear su cuenta o dentro
--    de los 7 días siguientes y antes de su primer pedido, queda como invitado. Cuando su primer servicio
--    termina sin devolución total (la garantía se cierra), quien invitó y el invitado reciben saldo en Walvo.
--    Contra el abuso:
--    - nadie usa su propio código, nadie usa dos códigos y dos personas no se pueden invitar entre sí;
--    - el pedido tiene que pagarse con saldo, valer al menos el mínimo y terminarse con el código de confirmación:
--      una cuenta falsa tiene que poner dinero real y recibir un servicio real;
--    - si ese servicio lo hizo quien invitó (o su empresa), no hay bono;
--    - quien invita recibe como máximo cierta cantidad de bonos en 30 días;
--    - el bono se entrega al cerrarse la garantía, así que un servicio devuelto no da bono;
--    - el saldo solo sirve para pagar servicios en Walvo: no se retira.
--
-- Todos los montos están en un solo lugar, la tabla configuracion (una sola fila). Para cambiarlos:
--   update configuracion set cargo_servicio_clp = 990;
-- en el SQL Editor de Supabase. El cambio rige para lo que pase desde ese momento.

-- 1. Configuración
create table configuracion (
  id                         boolean primary key default true check (id),
  cargo_servicio_clp         integer not null default 0 check (cargo_servicio_clp between 0 and 20000),
  referidos_activos          boolean not null default true,
  bono_referente_clp         integer not null default 0 check (bono_referente_clp between 0 and 50000),
  bono_referido_clp          integer not null default 0 check (bono_referido_clp between 0 and 50000),
  referido_pedido_minimo_clp integer not null default 0 check (referido_pedido_minimo_clp >= 0),
  referidos_max_mes          integer not null default 10 check (referidos_max_mes >= 0),
  referido_dias_vigencia     integer not null default 60 check (referido_dias_vigencia > 0),
  referido_dias_para_ingresar integer not null default 7 check (referido_dias_para_ingresar >= 0),
  actualizado_en             timestamptz not null default now()
);
comment on table configuracion is 'Montos del cargo de servicio y del programa de referidos. Una sola fila.';
insert into configuracion (cargo_servicio_clp, bono_referente_clp, bono_referido_clp, referido_pedido_minimo_clp,
                           referidos_max_mes, referido_dias_vigencia, referido_dias_para_ingresar)
values (790, 3000, 3000, 10000, 10, 60, 7);

create function _tocar_configuracion() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  return new;
end $$;
create trigger tocar_configuracion before update on configuracion
  for each row execute function _tocar_configuracion();

alter table configuracion enable row level security;
-- Todos la leen: el cargo se muestra antes de pagar, también a quien no tiene cuenta.
create policy configuracion_lectura on configuracion for select to anon, authenticated using (true);
revoke all on configuracion from anon, authenticated;
grant select on configuracion to anon, authenticated;

create function _config() returns configuracion
language sql stable security definer set search_path = public as $$
  select * from configuracion where id
$$;

-- 2. Cargo de servicio guardado en cada pago (0 en los pagos anteriores)
alter table pagos add column cargo_servicio_clp integer not null default 0 check (cargo_servicio_clp >= 0);

-- Cargo de servicio que pagó el cliente por una solicitud (0 si no pagó o si el pago es anterior al cargo).
create function _cargo_servicio_de(p_solicitud uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(max(cargo_servicio_clp), 0) from pagos where solicitud_id = p_solicitud
$$;

-- 3. Contratar: descuenta del saldo el precio más el cargo de servicio, en un solo movimiento.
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
  insert into solicitudes (cliente_id, servicio_id, comuna_id, direccion, indicaciones, inicio_programado, codigo_conf_hash)
  values (v_uid, p_servicio, p_comuna, trim(p_direccion), nullif(trim(p_indicaciones), ''), v_inicio,
          crypt(v_codigo, gen_salt('bf')))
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

-- 4. Devoluciones completas: devuelven también el cargo de servicio.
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
    v_saldo := _devolver_al_saldo(p_id, s.precio_clp + _cargo_servicio_de(p_id), 'Devolución por cancelación');
    perform _cambiar_estado(p_id, 'cancelado', case when v_saldo
      then 'Se devolvió el pago completo al saldo en Walvo del cliente.' else 'Se devolvió el pago completo al cliente.' end);
    return;
  end if;

  if s.inicio_programado <= now() then
    raise exception 'La hora del servicio ya pasó. Si hubo un problema, escríbele a Walvo';
  end if;
  -- Cancelación tardía: se cobra la mitad del precio y Walvo conserva el cargo de servicio.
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
  perform _cambiar_estado(p_id, 'rechazado', case when _devolver_al_saldo(p_id, s.precio_clp + _cargo_servicio_de(p_id),
      'Devolución: el prestador rechazó la solicitud')
    then 'Se devolvió el pago completo al saldo en Walvo del cliente.' else 'Se devolvió el pago completo al cliente.' end);
end $$;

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
    v_texto := case when _devolver_al_saldo(p_id, s.precio_clp + _cargo_servicio_de(p_id), format('Devolución total del pedido R-%s', s.numero))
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
    perform _cambiar_estado(r.id, 'vencido', case when _devolver_al_saldo(r.id, r.precio_clp + _cargo_servicio_de(r.id),
        'Devolución: nadie aceptó en 24 horas')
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

-- 5. Programa de referidos
create type estado_referido as enum ('pendiente', 'premiado', 'anulado');

-- Código de cada persona. 6 letras y números sin los que se confunden (0, O, 1, I).
create table codigos_referido (
  usuario_id uuid primary key references usuarios (id) on delete cascade,
  codigo     text not null unique check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  creado_en  timestamptz not null default now()
);

-- Quién invitó a quién. Una persona llega invitada una sola vez.
create table referidos (
  referido_id        uuid primary key references usuarios (id) on delete cascade,
  referente_id       uuid not null references usuarios (id) on delete cascade,
  estado             estado_referido not null default 'pendiente',
  creado_en          timestamptz not null default now(),
  vence_en           timestamptz not null,           -- el primer pedido tiene que hacerse antes de esta fecha
  solicitud_id       uuid references solicitudes (id),
  bono_referente_clp integer not null default 0,
  bono_referido_clp  integer not null default 0,
  premiado_en        timestamptz,
  detalle            text,
  check (referido_id <> referente_id)
);
create index referidos_referente_idx on referidos (referente_id, creado_en desc);

alter table codigos_referido enable row level security;
alter table referidos        enable row level security;
create policy codigos_referido_lectura on codigos_referido for select to authenticated
  using (usuario_id = (select auth.uid()) or (select es_admin()));
create policy referidos_lectura on referidos for select to authenticated
  using (referente_id = (select auth.uid()) or referido_id = (select auth.uid()) or (select es_admin()));
-- Solo se leen desde la API. Todo cambio pasa por las funciones de abajo.
revoke all on codigos_referido, referidos from anon, authenticated;
grant select on codigos_referido, referidos to authenticated;

create function _nuevo_codigo_referido() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := gen_random_bytes(6);
  v_codigo text := '';
begin
  for i in 0..5 loop
    v_codigo := v_codigo || substr(v_letras, get_byte(v_bytes, i) % 32 + 1, 1);
  end loop;
  return v_codigo;
end $$;

-- Código de la persona; lo crea la primera vez.
create function _codigo_referido(p_usuario uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_codigo text;
begin
  select codigo into v_codigo from codigos_referido where usuario_id = p_usuario;
  while v_codigo is null loop
    begin
      insert into codigos_referido (usuario_id, codigo) values (p_usuario, _nuevo_codigo_referido())
      on conflict (usuario_id) do nothing;
      select codigo into v_codigo from codigos_referido where usuario_id = p_usuario;
    exception when unique_violation then null;   -- el código ya era de otra persona: se prueba otro
    end;
  end loop;
  return v_codigo;
end $$;

-- Deja a p_referido como invitado del dueño del código. Responde con un error claro si no se puede.
create function _registrar_referido(p_referido uuid, p_codigo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  cfg      configuracion := _config();
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_ref    uuid;
  v_creado timestamptz;
begin
  if not cfg.referidos_activos then raise exception 'El programa de invitaciones está pausado'; end if;
  select usuario_id into v_ref from codigos_referido where codigo = v_codigo;
  if not found then raise exception 'Ese código de invitación no existe. Revisa que esté bien escrito'; end if;
  if v_ref = p_referido then raise exception 'No puedes usar tu propio código de invitación'; end if;
  -- Bloquea a la persona para que dos intentos al mismo tiempo no dejen dos invitaciones.
  select creado_en into v_creado from usuarios where id = p_referido for update;
  if not found then raise exception 'Cuenta no encontrada'; end if;
  if exists (select 1 from referidos where referido_id = p_referido) then
    raise exception 'Ya ingresaste un código de invitación';
  end if;
  if exists (select 1 from referidos where referido_id = v_ref and referente_id = p_referido) then
    raise exception 'No pueden invitarse el uno al otro';
  end if;
  if exists (select 1 from solicitudes where cliente_id = p_referido) then
    raise exception 'El código de invitación se ingresa antes de tu primer pedido';
  end if;
  if v_creado < now() - make_interval(days => cfg.referido_dias_para_ingresar) then
    raise exception 'El código de invitación se ingresa dentro de los % días después de crear tu cuenta', cfg.referido_dias_para_ingresar;
  end if;
  insert into referidos (referido_id, referente_id, vence_en)
  values (p_referido, v_ref, now() + make_interval(days => cfg.referido_dias_vigencia));
end $$;

-- La persona con sesión ingresa el código de quien la invitó (si no lo puso al crear su cuenta).
create function usar_codigo_referido(p_codigo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _registrar_referido(_exigir_sesion(), p_codigo);
end $$;

-- Todo lo del programa para la persona con sesión: su código, a quién invitó y quién la invitó.
create function mis_referidos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _exigir_sesion();
  cfg   configuracion := _config();
  v_yo  referidos;
  v_creado timestamptz;
  v_por_mi jsonb;
begin
  select * into v_yo from referidos where referido_id = v_uid;
  select creado_en into v_creado from usuarios where id = v_uid;
  select coalesce(jsonb_agg(jsonb_build_object(
           'nombre', split_part(u.nombre, ' ', 1),
           'estado', case when r.estado = 'pendiente' and r.vence_en < now() then 'vencido' else r.estado::text end,
           'creado_en', r.creado_en, 'vence_en', r.vence_en, 'premiado_en', r.premiado_en,
           'bono', r.bono_referente_clp, 'detalle', r.detalle) order by r.creado_en desc), '[]'::jsonb)
    into v_por_mi
    from referidos r join usuarios u on u.id = r.referido_id
   where r.referente_id = v_uid;
  return jsonb_build_object(
    'codigo', _codigo_referido(v_uid),
    'invitados', v_por_mi,
    'invitado_por', case when v_yo.referido_id is null then null else jsonb_build_object(
      'nombre', (select split_part(nombre, ' ', 1) from usuarios where id = v_yo.referente_id),
      'estado', case when v_yo.estado = 'pendiente' and v_yo.vence_en < now() then 'vencido' else v_yo.estado::text end,
      'vence_en', v_yo.vence_en, 'bono', v_yo.bono_referido_clp) end,
    'puede_ingresar', v_yo.referido_id is null and cfg.referidos_activos
      and not exists (select 1 from solicitudes where cliente_id = v_uid)
      and v_creado >= now() - make_interval(days => cfg.referido_dias_para_ingresar));
end $$;

-- Entrega los bonos cuando se cierra el primer servicio de una persona invitada.
create function _premiar_referido(p_solicitud uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  cfg    configuracion := _config();
  s      solicitudes;
  r      referidos;
  v_pago pagos;
  v_tope boolean;
  v_bono_ref integer;
  v_nombre text;
begin
  select * into s from solicitudes where id = p_solicitud;
  select * into r from referidos where referido_id = s.cliente_id and estado = 'pendiente' for update;
  if not found or not cfg.referidos_activos then return; end if;
  -- El pedido tiene que haberse hecho mientras la invitación estaba vigente.
  if s.creado_en > r.vence_en then return; end if;
  -- Pagado con saldo (dinero real que la persona recargó) y por al menos el mínimo.
  select * into v_pago from pagos where solicitud_id = p_solicitud order by pagado_en desc limit 1;
  if v_pago.proveedor is distinct from 'saldo_walvo' or s.precio_clp < cfg.referido_pedido_minimo_clp then return; end if;

  -- Si el servicio lo hizo quien invitó, o su empresa, no hay bono.
  if s.tecnico_id = r.referente_id
     or exists (select 1 from independientes i where i.prestador_id = s.prestador_id and i.usuario_id = r.referente_id)
     or exists (select 1 from empresa_miembros m where m.empresa_id = s.prestador_id and m.usuario_id = r.referente_id) then
    update referidos set estado = 'anulado', solicitud_id = p_solicitud,
           detalle = 'El primer servicio lo hizo quien invitó, así que no da bono.'
     where referido_id = r.referido_id;
    return;
  end if;

  v_tope := (select count(*) from referidos x where x.referente_id = r.referente_id and x.estado = 'premiado'
              and x.bono_referente_clp > 0 and x.premiado_en > now() - interval '30 days') >= cfg.referidos_max_mes;
  v_bono_ref := case when v_tope then 0 else cfg.bono_referente_clp end;
  select split_part(nombre, ' ', 1) into v_nombre from usuarios where id = s.cliente_id;

  if v_bono_ref > 0 then
    perform _mover_saldo(r.referente_id, 'bono_referido', v_bono_ref, p_solicitud, null,
      format('Bono por invitar a %s a Walvo', v_nombre));
  end if;
  if cfg.bono_referido_clp > 0 then
    perform _mover_saldo(s.cliente_id, 'bono_bienvenida', cfg.bono_referido_clp, p_solicitud, null,
      'Bono de bienvenida por llegar invitado a Walvo');
  end if;
  update referidos set estado = 'premiado', solicitud_id = p_solicitud, premiado_en = now(),
         bono_referente_clp = v_bono_ref, bono_referido_clp = cfg.bono_referido_clp,
         detalle = case when v_tope then format('Quien invitó ya recibió %s bonos en los últimos 30 días.', cfg.referidos_max_mes) end
   where referido_id = r.referido_id;
end $$;

-- Al cerrarse un servicio (garantía cumplida o reclamo resuelto sin devolución total) se revisa si da bono.
-- Un error aquí nunca impide cerrar el servicio: queda como aviso en el registro de la base.
create function _al_cerrar_solicitud() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform _premiar_referido(new.id);
  exception when others then
    raise warning 'No se pudo revisar el bono de referido del servicio %: %', new.id, sqlerrm;
  end;
  return null;
end $$;
create trigger premiar_referido after update of estado on solicitudes
  for each row when (new.estado = 'cerrado' and old.estado is distinct from new.estado)
  execute function _al_cerrar_solicitud();

-- Al crear la cuenta se puede traer el código en los metadatos del registro (codigo_referido).
-- Un código malo no impide crear la cuenta: simplemente no queda como invitado.
create or replace function crear_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.usuarios (id, nombre, correo)
  values (new.id,
          coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(new.email, '@', 1)),
          new.email)
  on conflict (id) do nothing;
  if nullif(trim(new.raw_user_meta_data ->> 'codigo_referido'), '') is not null then
    begin
      perform public._registrar_referido(new.id, new.raw_user_meta_data ->> 'codigo_referido');
    exception when others then
      raise log 'Código de invitación no usado al crear la cuenta %: %', new.id, sqlerrm;
    end;
  end if;
  return new;
end $$;

-- 6. Permisos
revoke execute on function _config(), _cargo_servicio_de(uuid), _nuevo_codigo_referido(), _codigo_referido(uuid),
  _registrar_referido(uuid, text), _premiar_referido(uuid), _al_cerrar_solicitud(), _tocar_configuracion()
  from public, anon, authenticated, service_role;
revoke execute on function usar_codigo_referido(text), mis_referidos() from public, anon;
grant execute on function usar_codigo_referido(text), mis_referidos() to authenticated;
-- Las funciones redefinidas con "create or replace" conservan sus permisos anteriores.

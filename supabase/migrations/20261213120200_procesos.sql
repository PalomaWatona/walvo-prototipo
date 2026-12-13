-- Walvo: procesos de negocio como funciones de la base (se llaman con supabase.rpc).
-- Cada función revisa quién la llama y el estado de la solicitud, y deja el historial con una nota.
-- Reglas del documento 2.0: comisión según el prestador (12 % por defecto), retención de garantía 15 %,
-- 24 horas para aceptar, garantía de 14 días y código de confirmación de 4 dígitos.
-- La pasarela de pago todavía no está conectada: contratar() registra un pago "simulado" aprobado.

-- 1. Utilidades internas
create function formato_clp(n integer) returns text
language sql immutable set search_path = public as $$
  select '$' || replace(to_char(n, 'FM999,999,999,999'), ',', '.')
$$;

create function _cambiar_estado(p_id uuid, p_estado estado_solicitud, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('walvo.nota', coalesce(p_nota, ''), true);
  update solicitudes set estado = p_estado where id = p_id;
  perform set_config('walvo.nota', '', true);
end $$;

create function _exigir_sesion() returns uuid
language plpgsql stable set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Inicia sesión para continuar' using errcode = '28000'; end if;
  return v;
end $$;

-- Lee la solicitud bloqueándola, para que dos clics seguidos no la cambien dos veces.
create function _solicitud(p_id uuid) returns solicitudes
language plpgsql security definer set search_path = public as $$
declare s solicitudes;
begin
  select * into s from solicitudes where id = p_id for update;
  if not found then raise exception 'No encontramos ese servicio'; end if;
  return s;
end $$;

create function _es_del_prestador(s solicitudes) returns boolean
language sql stable security definer set search_path = public as $$
  select s.prestador_id in (select mis_prestadores()) or s.tecnico_id = auth.uid()
$$;

-- 2. Chat: datos de contacto antes del primer servicio. Debe calzar con js/reglas.js.
create function contiene_contacto(t text) returns boolean
language sql immutable set search_path = public as $$
  select t ~ '(\+?56[\s.-]?)?9[\s.-]?\d{4}[\s.-]?\d{4}'                       -- celular chileno
      or regexp_replace(t, '[\s.-]', '', 'g') ~ '\d{8,}'                     -- números largos o cuentas
      or t ~ '[^\s@]+@[^\s@]+\.[^\s@]+'                                      -- correo
      or t ~ '(^|[^A-Za-z0-9_])@[A-Za-z0-9_.]{2,}'                            -- @usuario
      or t ~* '(https?://|www\.|wa\.me/|t\.me/)'                              -- enlaces
      or t ~* '(whats?app|wsp|wasap|instagram|insta\M|telegram|facebook|tiktok|cuenta (rut|corriente|vista)|transfi[eé]reme|transferencia|por fuera)'
$$;

create function ocultar_contacto(t text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(t,
    '[^\s@]+@[^\s@]+\.[^\s@]+', '[dato de contacto oculto]', 'g'),                       -- correos
    '(https?://|www\.|wa\.me/|t\.me/)\S*', '[dato de contacto oculto]', 'gi'),             -- enlaces
    '@[A-Za-z0-9_.]{2,}', '[dato de contacto oculto]', 'g'),                               -- @usuario
    '(\m(instagram|insta|ig|tiktok|telegram|facebook|fb)\s*(:|es|como)?\s+)[A-Za-z0-9_.]*[0-9_.][A-Za-z0-9_.]*',
    '\1[dato de contacto oculto]', 'gi'),                                                  -- usuario sin @
    '\+?\d[\d\s.-]{6,}\d', '[dato de contacto oculto]', 'g')                               -- teléfonos y cuentas
$$;

-- 3. Cliente: contratar y pagar (pago simulado aprobado al instante)
create function contratar(p_servicio uuid, p_comuna integer, p_direccion text, p_fecha date, p_hora time,
                          p_indicaciones text default null, p_medio text default 'Tarjeta de crédito')
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid    uuid := _exigir_sesion();
  v_serv   servicios;
  v_prest  prestadores;
  v_inicio timestamptz := (p_fecha + p_hora) at time zone 'America/Santiago';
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

create function cancelar_solicitud(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes := _solicitud(p_id);
begin
  if s.cliente_id is distinct from _exigir_sesion() then raise exception 'Solo el cliente puede cancelar'; end if;
  if s.estado not in ('pagado', 'aceptado') then raise exception 'Este servicio ya no se puede cancelar'; end if;
  if s.estado = 'aceptado' and s.inicio_programado < now() + interval '24 hours' then
    raise exception 'Faltan menos de 24 horas: la cancelación sin costo ya no está disponible';
  end if;
  update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado = 'aprobado';
  perform _cambiar_estado(p_id, 'cancelado', 'Se devolvió el pago completo al cliente.');
end $$;

-- 4. Prestador: aceptar, rechazar, llegar y confirmar con el código del cliente
create function aceptar_solicitud(p_id uuid, p_tecnico uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
  v_tec uuid := p_tecnico;
  v_nombre text;
begin
  perform _exigir_sesion();
  if s.prestador_id not in (select mis_prestadores()) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'pagado' then raise exception 'Esta solicitud ya fue respondida'; end if;
  if s.acepta_antes_de < now() then raise exception 'Pasaron las 24 horas para aceptar'; end if;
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

create function rechazar_solicitud(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes := _solicitud(p_id);
begin
  perform _exigir_sesion();
  if s.prestador_id not in (select mis_prestadores()) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'pagado' then raise exception 'Esta solicitud ya fue respondida'; end if;
  update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado = 'aprobado';
  perform _cambiar_estado(p_id, 'rechazado', 'Se devolvió el pago completo al cliente.');
end $$;

create function marcar_llegada(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes := _solicitud(p_id);
begin
  perform _exigir_sesion();
  if not _es_del_prestador(s) then raise exception 'Esta solicitud no es tuya'; end if;
  if s.estado <> 'aceptado' then raise exception 'El servicio no está agendado'; end if;
  perform _cambiar_estado(p_id, 'en_curso');
end $$;

-- Devuelve false si el código no coincide (y cuenta el intento); a los 5 intentos se bloquea.
create function confirmar_codigo(p_id uuid, p_codigo text) returns boolean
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
  values (p_id, now() + interval '14 days', coalesce(v_pago.retencion_clp, round(s.precio_clp * 0.15)));
  insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, programada_para)
  values (p_id, s.prestador_id, 'servicio',
          s.precio_clp - coalesce(v_pago.comision_clp, round(s.precio_clp * 0.12)) - coalesce(v_pago.retencion_clp, round(s.precio_clp * 0.15)),
          current_date + 1);
  perform _cambiar_estado(p_id, 'garantia_vigente', 'Pago al prestador y garantía retenida por 14 días.');
  return true;
end $$;

-- 5. Garantía y reclamos
create function reclamar_garantia(p_id uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes := _solicitud(p_id);
begin
  if s.cliente_id is distinct from _exigir_sesion() then raise exception 'Solo el cliente puede reclamar'; end if;
  if s.estado <> 'garantia_vigente'
     or not exists (select 1 from garantias g where g.solicitud_id = p_id and g.estado = 'vigente' and g.vence_en > now()) then
    raise exception 'La garantía de este servicio no está vigente';
  end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Cuéntanos qué pasó'; end if;
  insert into reportes (solicitud_id, autor_id, tipo, motivo) values (p_id, s.cliente_id, 'reclamo_garantia', trim(p_texto));
  update garantias set estado = 'reclamada' where solicitud_id = p_id;
  perform _cambiar_estado(p_id, 'en_disputa', 'Reclamo de garantía del cliente.');
end $$;

-- p_resultado: 'repetir' (el mismo prestador corrige), 'parcial' (se devuelve la retención) o 'total'.
create function resolver_reclamo(p_id uuid, p_resultado text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
  v_ret integer;
  v_texto text;
begin
  perform _exigir_sesion();
  if not es_admin() then raise exception 'Solo un administrador de Walvo resuelve reclamos'; end if;
  if s.estado <> 'en_disputa' then raise exception 'Este servicio no tiene un reclamo abierto'; end if;
  select monto_retenido into v_ret from garantias where solicitud_id = p_id;

  if p_resultado = 'repetir' then
    v_texto := 'El mismo prestador repite el servicio sin cobrar mano de obra.';
    update garantias set estado = 'vigente', resolucion = v_texto where solicitud_id = p_id;
    perform _cambiar_estado(p_id, 'garantia_vigente', v_texto);
  elsif p_resultado = 'parcial' then
    v_texto := format('Se devolvió la garantía retenida (%s) al cliente.', formato_clp(v_ret));
    update garantias set estado = 'ejecutada', resolucion = v_texto where solicitud_id = p_id;
    update pagos set estado = 'reembolso_parcial' where solicitud_id = p_id and estado = 'aprobado';
    perform _cambiar_estado(p_id, 'cerrado', v_texto);
  elsif p_resultado = 'total' then
    v_texto := 'Se devolvió todo al cliente y se descuenta al prestador.';
    update garantias set estado = 'ejecutada', resolucion = v_texto where solicitud_id = p_id;
    update pagos set estado = 'reembolsado' where solicitud_id = p_id and estado in ('aprobado', 'reembolso_parcial');
    perform _cambiar_estado(p_id, 'reembolsado', v_texto);
  else
    raise exception 'Resultado no válido: usa repetir, parcial o total';
  end if;

  update reportes set estado = 'resuelto', resuelto_por = auth.uid(), resolucion = v_texto
   where solicitud_id = p_id and estado in ('abierto', 'en_revision');
end $$;

-- 6. Vencimientos: solicitudes sin respuesta en 24 horas y garantías cumplidas.
-- Lo puede correr un administrador desde el panel, o pg_cron cada 10 minutos:
-- select cron.schedule('vencimientos', '*/10 * * * *', 'select procesar_vencimientos()');
create function procesar_vencimientos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_vencidas integer := 0;
  v_cerradas integer := 0;
begin
  if auth.uid() is not null and not es_admin() then raise exception 'Solo un administrador de Walvo'; end if;

  for r in select id from solicitudes where estado = 'pagado' and acepta_antes_de < now() for update loop
    update pagos set estado = 'reembolsado' where solicitud_id = r.id and estado = 'aprobado';
    perform _cambiar_estado(r.id, 'vencido', 'Nadie aceptó en 24 horas: se devolvió el pago completo al cliente.');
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

-- 7. Chat. Devuelve true si el mensaje traía datos de contacto (se guardan ocultos y marcados).
create function enviar_mensaje(p_id uuid, p_texto text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes;
  v_uid uuid := _exigir_sesion();
  v_texto text := trim(coalesce(p_texto, ''));
  v_marcar boolean := false;
begin
  select * into s from solicitudes where id = p_id;
  if not found or not (s.cliente_id = v_uid or _es_del_prestador(s)) then raise exception 'No participas en este servicio'; end if;
  if s.estado in ('cerrado', 'rechazado', 'cancelado', 'reembolsado', 'vencido') then
    raise exception 'La conversación de este servicio está cerrada';
  end if;
  if v_texto = '' then raise exception 'Escribe un mensaje'; end if;
  if length(v_texto) > 2000 then raise exception 'El mensaje es demasiado largo'; end if;

  -- Hasta el primer servicio confirmado no se comparten datos de contacto.
  if not exists (select 1 from solicitud_eventos e where e.solicitud_id = p_id and e.a_estado = 'confirmado')
     and contiene_contacto(v_texto) then
    v_marcar := true;
    v_texto := ocultar_contacto(v_texto);
  end if;
  insert into mensajes (solicitud_id, emisor_id, texto, contiene_contacto) values (p_id, v_uid, v_texto, v_marcar);
  return v_marcar;
end $$;

-- 8. Postulación y verificación de prestadores
create function postular(p_tipo tipo_prestador, p_nombre text, p_rut text, p_descripcion text,
                         p_categorias smallint[], p_comunas integer[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _exigir_sesion();
  v_id  uuid;
begin
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Falta el nombre o razón social'; end if;
  if p_rut !~* '^[0-9.]{7,10}-[0-9k]$' then raise exception 'El RUT debe tener el formato 12.345.678-9'; end if;
  if exists (select 1 from prestadores where rut = upper(p_rut)) then raise exception 'Ya existe una postulación con ese RUT'; end if;
  if p_tipo = 'independiente' and exists (select 1 from independientes where usuario_id = v_uid) then
    raise exception 'Tu cuenta ya tiene un perfil de prestador independiente';
  end if;

  insert into prestadores (tipo, rut, nombre_visible, descripcion)
  values (p_tipo, upper(p_rut), trim(p_nombre), nullif(trim(p_descripcion), ''))
  returning id into v_id;
  if p_tipo = 'independiente' then
    insert into independientes (prestador_id, usuario_id) values (v_id, v_uid);
  else
    insert into empresas (prestador_id, razon_social) values (v_id, trim(p_nombre));
    insert into empresa_miembros (empresa_id, usuario_id, rol) values (v_id, v_uid, 'administrador');
  end if;
  insert into cobertura (comuna_id, prestador_id)
  select distinct c, v_id from unnest(coalesce(p_comunas, '{}')) c where c in (select id from comunas);
  insert into prestador_categorias (prestador_id, categoria_id)
  select distinct v_id, c from unnest(coalesce(p_categorias, '{}')) c where c in (select id from categorias);
  return v_id;
end $$;

create function verificar_prestador(p_id uuid, p_aprobar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _exigir_sesion();
  if not es_admin() then raise exception 'Solo un administrador de Walvo verifica prestadores'; end if;
  update prestadores set estado_verificacion = case when p_aprobar then 'aprobado' else 'rechazado' end::estado_verificacion
   where id = p_id and estado_verificacion = 'pendiente';
  if not found then raise exception 'Esta postulación ya fue revisada'; end if;
  update documentos set estado = case when p_aprobar then 'aprobado' else 'rechazado' end where prestador_id = p_id;
end $$;

-- 9. Permisos: las funciones internas no se llaman desde la API; las públicas solo con sesión iniciada.
revoke execute on function _cambiar_estado(uuid, estado_solicitud, text), _solicitud(uuid),
  _es_del_prestador(solicitudes), _exigir_sesion(), crear_usuario(), completar_solicitud(), tocar_solicitud(),
  registrar_evento(), tocar_conversacion(), validar_resena(), recalcular_calificacion()
  from public, anon, authenticated;
revoke execute on function contratar(uuid, integer, text, date, time, text, text), cancelar_solicitud(uuid),
  aceptar_solicitud(uuid, uuid), rechazar_solicitud(uuid), marcar_llegada(uuid), confirmar_codigo(uuid, text),
  reclamar_garantia(uuid, text), resolver_reclamo(uuid, text), procesar_vencimientos(), enviar_mensaje(uuid, text),
  postular(tipo_prestador, text, text, text, smallint[], integer[]), verificar_prestador(uuid, boolean)
  from public, anon;
grant execute on function contratar(uuid, integer, text, date, time, text, text), cancelar_solicitud(uuid),
  aceptar_solicitud(uuid, uuid), rechazar_solicitud(uuid), marcar_llegada(uuid), confirmar_codigo(uuid, text),
  reclamar_garantia(uuid, text), resolver_reclamo(uuid, text), procesar_vencimientos(), enviar_mensaje(uuid, text),
  postular(tipo_prestador, text, text, text, smallint[], integer[]), verificar_prestador(uuid, boolean)
  to authenticated;

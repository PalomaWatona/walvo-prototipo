-- Walvo: esquema base según el MER extendido (documento de análisis v2.0, sección 9.2).
-- Montos en pesos chilenos como integer: sin decimales ni errores de redondeo.
--
-- Agregados respecto del MER publicado, todos para que el prototipo web funcione igual que antes:
--   categorias.descripcion, prestadores.descripcion, prestador_categorias (lo que declara al postular),
--   solicitudes.numero (número corto visible, R-1001), solicitudes.indicaciones, solicitudes.intentos_codigo,
--   solicitud_eventos.nota, pagos.medio (crédito, débito, dinero en cuenta) y codigos_confirmacion
--   (el código en claro, visible solo para el cliente; el MER guarda solo el hash).

create extension if not exists pgcrypto with schema extensions;

-- 1. Tipos enumerados: los estados los fija el proceso de negocio
create type tipo_prestador      as enum ('independiente', 'empresa');
create type estado_verificacion as enum ('pendiente', 'aprobado', 'rechazado', 'suspendido');
create type rol_empresa         as enum ('administrador', 'tecnico');
create type unidad_cobro        as enum ('servicio', 'bloque_horas', 'tamano', 'clase', 'unidad', 'persona');
create type estado_solicitud    as enum ('pagado', 'aceptado', 'en_curso', 'confirmado', 'garantia_vigente',
                                         'cerrado', 'rechazado', 'vencido', 'cancelado', 'en_disputa', 'reembolsado');
create type estado_pago         as enum ('pendiente', 'aprobado', 'rechazado', 'reembolsado', 'reembolso_parcial');
create type estado_garantia     as enum ('vigente', 'reclamada', 'liberada', 'ejecutada');
create type tipo_liquidacion    as enum ('servicio', 'garantia');
create type estado_liquidacion  as enum ('programada', 'enviada', 'pagada', 'fallida');
create type tipo_reporte        as enum ('reporte', 'reclamo_garantia', 'disputa');
create type estado_reporte      as enum ('abierto', 'en_revision', 'resuelto', 'descartado');

-- 2. Referencias
create table comunas (
  id     integer primary key,            -- código CUT
  nombre text not null,
  region text not null
);

create table categorias (
  id          smallint generated always as identity primary key,
  nombre      text not null,
  slug        text not null unique,
  descripcion text,
  activa      boolean not null default true
);

-- 3. Usuarios: especialización {o, total}
create table usuarios (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nombre             text not null,
  correo             text unique,
  telefono           text,
  foto_url           text,
  es_admin           boolean not null default false,   -- define la subclase ADMIN_WALVO
  comuna_habitual_id integer references comunas (id),   -- atributo de CLIENTE
  creado_en          timestamptz not null default now()
);

-- Cada cuenta nueva de Supabase Auth crea su fila en usuarios (el nombre viene de los metadatos del registro).
create function crear_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.usuarios (id, nombre, correo)
  values (new.id,
          coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(new.email, '@', 1)),
          new.email)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger al_crear_cuenta after insert on auth.users
  for each row execute function crear_usuario();

-- 4. Prestadores: especialización {d, total} por "tipo" (una tabla por clase)
create table prestadores (
  id                  uuid primary key default gen_random_uuid(),
  tipo                tipo_prestador not null,
  rut                 text not null unique,
  nombre_visible      text not null,
  descripcion         text,
  estado_verificacion estado_verificacion not null default 'pendiente',
  calificacion_prom   numeric(3,2) not null default 0,   -- desnormalizado (trigger en resenas)
  n_resenas           integer not null default 0,        -- desnormalizado (trigger en resenas)
  cuenta_pasarela_id  text,
  comision_pct        numeric(4,2) not null default 12,
  creado_en           timestamptz not null default now(),
  unique (id, tipo)                                       -- permite la FK compuesta de abajo
);
create index prest_pendientes_idx on prestadores (creado_en) where estado_verificacion = 'pendiente';

-- La FK (prestador_id, tipo) impide que un prestador sea independiente y empresa a la vez (disyunción)
create table independientes (
  prestador_id uuid primary key,
  tipo         tipo_prestador not null default 'independiente' check (tipo = 'independiente'),
  usuario_id   uuid not null unique references usuarios (id),  -- subclase compartida con USUARIO
  tipo_boleta  text,
  foreign key (prestador_id, tipo) references prestadores (id, tipo) on delete cascade
);

create table empresas (
  prestador_id       uuid primary key,
  tipo               tipo_prestador not null default 'empresa' check (tipo = 'empresa'),
  razon_social       text not null,
  giro               text,
  inicio_actividades date,
  representante      text,
  foreign key (prestador_id, tipo) references prestadores (id, tipo) on delete cascade
);

create table empresa_miembros (          -- relación PERTENECE (M:N)
  empresa_id uuid references empresas (prestador_id) on delete cascade,
  usuario_id uuid references usuarios (id) on delete cascade,
  rol        rol_empresa not null default 'tecnico',
  activo     boolean not null default true,
  primary key (empresa_id, usuario_id)
);
create index miembros_usuario_idx on empresa_miembros (usuario_id) where activo;

create table documentos (                -- entidad débil de PRESTADOR
  prestador_id uuid references prestadores (id) on delete cascade,
  tipo         text,                     -- cedula, selfie, antecedentes, empresa
  archivo_path text not null,            -- ruta dentro del bucket privado "documentos"
  estado       text not null default 'pendiente',
  subido_en    timestamptz not null default now(),
  primary key (prestador_id, tipo)
);

create table prestador_categorias (      -- categorías que declara al postular
  prestador_id uuid references prestadores (id) on delete cascade,
  categoria_id smallint references categorias (id),
  primary key (prestador_id, categoria_id)
);

-- 5. Catálogo
create table cobertura (                 -- relación CUBRE (M:N); la comuna va primero porque se filtra por ella
  comuna_id    integer references comunas (id),
  prestador_id uuid references prestadores (id) on delete cascade,
  primary key (comuna_id, prestador_id)
);
create index cobertura_prestador_idx on cobertura (prestador_id);

create table servicios (
  id           uuid primary key default gen_random_uuid(),
  prestador_id uuid not null references prestadores (id) on delete cascade,
  categoria_id smallint not null references categorias (id),
  nombre       text not null,
  incluye      text,                     -- una línea por ítem
  precio_clp   integer not null check (precio_clp > 0),
  unidad       unidad_cobro not null,
  duracion_min smallint,
  activo       boolean not null default true,
  busqueda     tsvector generated always as
               (to_tsvector('spanish', coalesce(nombre, '') || ' ' || coalesce(incluye, ''))) stored
);
create index servicios_prestador_idx on servicios (prestador_id);
create index servicios_categoria_idx on servicios (categoria_id, precio_clp) where activo;
create index servicios_busqueda_gin  on servicios using gin (busqueda);   -- búsqueda por texto

-- 6. Solicitud y sus dependientes
create table solicitudes (
  id                uuid primary key default gen_random_uuid(),
  numero            bigint generated always as identity (start with 1001) unique,  -- R-1001 para mostrar
  cliente_id        uuid not null references usuarios (id),
  servicio_id       uuid not null references servicios (id),
  prestador_id      uuid not null references prestadores (id),  -- copia de servicios.prestador_id
  tecnico_id        uuid references usuarios (id),
  comuna_id         integer not null references comunas (id),
  direccion         text not null,
  indicaciones      text,
  inicio_programado timestamptz not null,
  estado            estado_solicitud not null default 'pagado',
  precio_clp        integer not null,                           -- precio congelado al contratar
  codigo_conf_hash  text,
  intentos_codigo   smallint not null default 0,
  acepta_antes_de   timestamptz not null,
  ultimo_mensaje_en timestamptz,                                -- desnormalizado (trigger en mensajes)
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);
create index sol_cliente_idx      on solicitudes (cliente_id, creado_en desc);           -- Mis servicios
create index sol_prestador_idx    on solicitudes (prestador_id, creado_en desc);         -- historial
create index sol_bandeja_idx      on solicitudes (prestador_id, inicio_programado)       -- bandeja activa
  where estado in ('pagado', 'aceptado', 'en_curso', 'en_disputa');
create index sol_tecnico_idx      on solicitudes (tecnico_id, inicio_programado)         -- agenda del técnico
  where estado in ('aceptado', 'en_curso');
create index sol_por_vencer_idx   on solicitudes (acepta_antes_de) where estado = 'pagado';  -- tarea de 24 h
create index sol_conv_cliente_idx on solicitudes (cliente_id, ultimo_mensaje_en desc)
  where ultimo_mensaje_en is not null;
create index sol_conv_prest_idx   on solicitudes (prestador_id, ultimo_mensaje_en desc)
  where ultimo_mensaje_en is not null;
create index sol_servicio_idx     on solicitudes (servicio_id);

create table codigos_confirmacion (      -- 1:1, solo lo lee el cliente (RLS)
  solicitud_id uuid primary key references solicitudes (id) on delete cascade,
  codigo       text not null check (codigo ~ '^\d{4}$')
);

create table mensajes (                  -- débil: clave (solicitud_id, n)
  solicitud_id      uuid references solicitudes (id) on delete cascade,
  n                 bigint generated always as identity,
  emisor_id         uuid not null references usuarios (id),
  texto             text not null,
  contiene_contacto boolean not null default false,
  creado_en         timestamptz not null default now(),
  primary key (solicitud_id, n)          -- el chat se lee por este índice, del más nuevo al más viejo
);

create table solicitud_eventos (         -- débil: historial de estados (auditoría y métricas)
  solicitud_id uuid references solicitudes (id) on delete cascade,
  n            bigint generated always as identity,
  de_estado    estado_solicitud,
  a_estado     estado_solicitud not null,
  actor_id     uuid references usuarios (id),
  nota         text,
  creado_en    timestamptz not null default now(),
  primary key (solicitud_id, n)
);

create table pagos (
  id               uuid primary key default gen_random_uuid(),
  solicitud_id     uuid not null references solicitudes (id),
  proveedor        text not null,          -- 'mercadopago', 'webpay' o 'simulado' mientras no haya pasarela
  pasarela_pago_id text not null,
  medio            text,                   -- tarjeta de crédito, débito o dinero en cuenta
  monto_clp        integer not null check (monto_clp > 0),
  comision_clp     integer not null,
  retencion_clp    integer not null,
  estado           estado_pago not null,
  pagado_en        timestamptz,
  unique (proveedor, pasarela_pago_id)     -- idempotencia de los avisos de la pasarela
);
create index pagos_solicitud_idx on pagos (solicitud_id);
create index pagos_fecha_idx     on pagos (pagado_en);       -- conciliación mensual por rango

create table garantias (                 -- débil 1:1
  solicitud_id   uuid primary key references solicitudes (id) on delete cascade,
  vence_en       timestamptz not null,
  monto_retenido integer not null,
  estado         estado_garantia not null default 'vigente',
  resolucion     text
);
create index gar_por_vencer_idx on garantias (vence_en) where estado = 'vigente';

create table liquidaciones (
  id                   uuid primary key default gen_random_uuid(),
  solicitud_id         uuid not null references solicitudes (id),
  prestador_id         uuid not null references prestadores (id),
  tipo                 tipo_liquidacion not null,
  monto_clp            integer not null check (monto_clp >= 0),
  estado               estado_liquidacion not null default 'programada',
  programada_para      date not null,
  pasarela_transfer_id text unique,
  unique (solicitud_id, tipo)              -- a lo más una liquidación del servicio y una de garantía
);
create index liq_prestador_idx  on liquidaciones (prestador_id, programada_para desc);
create index liq_pendientes_idx on liquidaciones (programada_para) where estado = 'programada';

create table resenas (                   -- débil 1:1: una reseña por servicio
  solicitud_id uuid primary key references solicitudes (id),
  prestador_id uuid not null references prestadores (id),     -- copia, la llena el trigger
  autor_id     uuid not null references usuarios (id),
  puntaje      smallint not null check (puntaje between 1 and 5),
  comentario   text,
  visible      boolean not null default true,
  creado_en    timestamptz not null default now()
);
create index resenas_prestador_idx on resenas (prestador_id, creado_en desc) where visible;

create table reportes (
  id           uuid primary key default gen_random_uuid(),
  solicitud_id uuid references solicitudes (id),
  autor_id     uuid not null references usuarios (id),
  tipo         tipo_reporte not null,
  motivo       text not null,
  estado       estado_reporte not null default 'abierto',
  resuelto_por uuid references usuarios (id),
  resolucion   text,
  creado_en    timestamptz not null default now()
);
create index reportes_abiertos_idx  on reportes (creado_en) where estado in ('abierto', 'en_revision');
create index reportes_solicitud_idx on reportes (solicitud_id);

-- 7. Triggers que mantienen lo desnormalizado
create function completar_solicitud() returns trigger language plpgsql as $$
begin
  select s.prestador_id, s.precio_clp into new.prestador_id, new.precio_clp
  from servicios s where s.id = new.servicio_id and s.activo;
  if not found then raise exception 'Servicio no disponible'; end if;
  new.acepta_antes_de := coalesce(new.acepta_antes_de, now() + interval '24 hours');
  return new;
end $$;
create trigger solicitudes_completar before insert on solicitudes
  for each row execute function completar_solicitud();

create function tocar_solicitud() returns trigger language plpgsql as $$
begin
  new.actualizado_en := now();
  return new;
end $$;
create trigger solicitudes_tocar before update on solicitudes
  for each row execute function tocar_solicitud();

-- Cada cambio de estado deja un evento. La nota la pone la función que cambia el estado
-- con set_config('walvo.nota', ..., true), válida solo dentro de esa transacción.
create function registrar_evento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then
    insert into solicitud_eventos (solicitud_id, de_estado, a_estado, actor_id, nota)
    values (new.id, case when tg_op = 'UPDATE' then old.estado end, new.estado, auth.uid(),
            nullif(current_setting('walvo.nota', true), ''));
  end if;
  return null;
end $$;
create trigger solicitudes_evento after insert or update of estado on solicitudes
  for each row execute function registrar_evento();

create function tocar_conversacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update solicitudes set ultimo_mensaje_en = new.creado_en where id = new.solicitud_id;
  return null;
end $$;
create trigger mensajes_tocar after insert on mensajes
  for each row execute function tocar_conversacion();

create function validar_resena() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select s.prestador_id into new.prestador_id
  from solicitudes s
  where s.id = new.solicitud_id and s.cliente_id = new.autor_id
    and s.estado in ('confirmado', 'garantia_vigente', 'cerrado');
  if not found then raise exception 'Solo se reseña un servicio pagado y confirmado'; end if;
  return new;
end $$;
create trigger resenas_validar before insert on resenas
  for each row execute function validar_resena();

-- La calificación del prestador se recalcula con cada reseña nueva, editada, oculta o borrada.
create function recalcular_calificacion() returns trigger
language plpgsql security definer set search_path = public as $$
declare p uuid := coalesce(new.prestador_id, old.prestador_id);
begin
  update prestadores pr
     set calificacion_prom = coalesce(a.prom, 0), n_resenas = a.n
    from (select round(avg(puntaje), 2) as prom, count(*)::int as n
            from resenas where prestador_id = p and visible) a
   where pr.id = p;
  return null;
end $$;
create trigger resenas_calificacion after insert or update of visible, puntaje or delete on resenas
  for each row execute function recalcular_calificacion();

-- 8. Búsqueda del catálogo: una fila por (comuna, servicio), lista para ordenar.
-- El prototipo lee las tablas directamente; esta vista rinde cuando el catálogo crezca.
create materialized view catalogo_busqueda as
select c.comuna_id, s.categoria_id, s.id as servicio_id, s.prestador_id,
       s.nombre, s.precio_clp, s.unidad,
       p.nombre_visible, p.calificacion_prom, p.n_resenas
  from servicios s
  join prestadores p on p.id = s.prestador_id and p.estado_verificacion = 'aprobado'
  join cobertura c   on c.prestador_id = s.prestador_id
 where s.activo;
create unique index cat_pk_idx on catalogo_busqueda (comuna_id, servicio_id);   -- requisito de CONCURRENTLY
create index cat_busqueda_idx  on catalogo_busqueda
  (comuna_id, categoria_id, calificacion_prom desc, precio_clp, servicio_id);
-- Refresco con pg_cron cada 5 minutos (activa la extensión pg_cron en el panel antes):
-- select cron.schedule('catalogo', '*/5 * * * *', 'refresh materialized view concurrently catalogo_busqueda');

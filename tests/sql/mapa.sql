-- Pruebas del punto en el mapa y del punto de partida del prestador (migración 20261214060000).
-- Corren dentro de una transacción que se deshace al final, así que no dejan cambios.
-- Se corren con tests/sql/correr.sh (Postgres local con el seed cargado). Cualquier falla detiene el script.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

create function pruebas.debe_fallar(p_que text, p_sql text, p_estado text default '42501', p_texto text default null)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA: % se ejecutó y debía fallar', p_que;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'FALLA:%' then raise; end if;
  if sqlstate <> p_estado or (p_texto is not null and sqlerrm not like '%' || p_texto || '%') then
    raise exception 'FALLA: % falló con % (%) y se esperaba % %', p_que, sqlstate, sqlerrm, p_estado, coalesce(p_texto, '');
  end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.exigir(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.como(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true)
$$;

create function pruebas.cuenta(p_correo text, p_saldo integer) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); v_rec uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at) values (v, p_correo, '{"nombre":"Cliente Prueba"}', now());
  insert into recargas (usuario_id, medio, monto_clp, estado, referencia) values (v, 'transferencia', p_saldo, 'aprobada', 'Prueba')
  returning id into v_rec;
  perform _mover_saldo(v, 'recarga', p_saldo, null, v_rec, 'Recarga de prueba');
  return v;
end $$;

-- Hora de inicio en hora de Chile, a tantos minutos desde ahora.
create function pruebas.en(p_min integer) returns timestamp language sql stable as $$
  select date_trunc('minute', (now() + make_interval(mins => p_min)) at time zone 'America/Santiago')
$$;

create table pruebas.ids (clave text primary key, valor uuid);
grant select, insert on pruebas.ids to anon, authenticated;
create function pruebas.id(p text) returns uuid language sql stable as $$ select valor from pruebas.ids where clave = p $$;
create function pruebas.comuna() returns integer language sql stable as $$
  select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') order by comuna_id limit 1
$$;
-- Cuántas solicitudes de prueba ve quien llama, y cuántas con el punto del mapa.
create function pruebas.veo(p_clave text) returns boolean language sql stable as $$
  select exists (select 1 from public.solicitudes where id = pruebas.id(p_clave) and latitud is not null)
$$;
grant execute on all functions in schema pruebas to anon, authenticated;

insert into pruebas.ids values
  ('vet', '34834f0b-a5bd-4fe7-8f1f-6ff953027a91'),         -- consulta veterinaria de urgencia (VetMóvil)
  ('vetmovil', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6');
insert into pruebas.ids select 'admin_vet', usuario_id from empresa_miembros
 where empresa_id = pruebas.id('vetmovil') and rol = 'administrador' limit 1;
insert into pruebas.ids select 'tecnico_vet', usuario_id from empresa_miembros
 where empresa_id = pruebas.id('vetmovil') and rol = 'tecnico' limit 1;
-- Otro prestador cualquiera (un independiente que no es VetMóvil).
insert into pruebas.ids select 'otro_prestador', i.usuario_id from independientes i
 where i.prestador_id <> pruebas.id('vetmovil') limit 1;
insert into pruebas.ids select 'otro_prestador_id', i.prestador_id from independientes i where i.usuario_id = pruebas.id('otro_prestador');
insert into pruebas.ids select 'admin', id from usuarios where es_admin limit 1;
insert into pruebas.ids values ('cliente', pruebas.cuenta('mapa@prueba.test', 300000));
insert into pruebas.ids values ('otro_cliente', pruebas.cuenta('vecino@prueba.test', 10000));

select pruebas.exigir('hay administrador de VetMóvil, técnico, otro prestador y administrador de Walvo',
  pruebas.id('admin_vet') is not null and pruebas.id('tecnico_vet') is not null
  and pruebas.id('otro_prestador') is not null and pruebas.id('admin') is not null);

-- Horario de prueba de 00:00 a 23:59 hoy y mañana (hora de Chile).
delete from servicio_horarios where servicio_id = pruebas.id('vet');
insert into servicio_horarios (servicio_id, fecha, desde, hasta)
select pruebas.id('vet'), (now() at time zone 'America/Santiago')::date + d, '00:00', '23:59' from generate_series(0, 1) d;
do $$
begin
  if (pruebas.en(300))::time > time '22:58' or (pruebas.en(300))::time < (pruebas.en(60))::time then
    raise exception 'FALLA: la prueba del mapa no se puede correr cerca de la medianoche de Chile; corre de nuevo en unas horas';
  end if;
end $$;

------------------------------------------------------------------------------------------------
-- 1. Contratar con el punto del mapa
set local role authenticated;
select pruebas.como(pruebas.id('cliente'));
insert into pruebas.ids select 'con_punto', contratar(pruebas.id('vet'), pruebas.comuna(), 'Av. Brasil 1000', pruebas.en(60)::date,
  pruebas.en(60)::time, null, 'Dinero en cuenta', -34.1708123456, -70.7444129876);
select pruebas.exigir('el punto queda guardado con 6 decimales',
  (select latitud = -34.170812 and longitud = -70.744413 from solicitudes where id = pruebas.id('con_punto')));
insert into pruebas.ids select 'sin_punto', contratar(pruebas.id('vet'), pruebas.comuna(), 'Calle sin mapa 1', pruebas.en(180)::date,
  pruebas.en(180)::time);
select pruebas.exigir('se puede contratar sin punto (como antes)',
  (select latitud is null and longitud is null from solicitudes where id = pruebas.id('sin_punto')));
select pruebas.debe_fallar('contratar con latitud y sin longitud',
  $q$select contratar(pruebas.id('vet'), pruebas.comuna(), 'Calle 1', pruebas.en(240)::date, pruebas.en(240)::time,
     null, 'Dinero en cuenta', -34.17, null)$q$, 'P0001', 'latitud o la longitud');
select pruebas.debe_fallar('contratar con un punto en Buenos Aires',
  $q$select contratar(pruebas.id('vet'), pruebas.comuna(), 'Calle 1', pruebas.en(240)::date, pruebas.en(240)::time,
     null, 'Dinero en cuenta', -34.6037, -58.3816)$q$, 'P0001', 'no está en Chile');
select pruebas.debe_fallar('contratar con latitud y longitud al revés',
  $q$select contratar(pruebas.id('vet'), pruebas.comuna(), 'Calle 1', pruebas.en(240)::date, pruebas.en(240)::time,
     null, 'Dinero en cuenta', -70.74, -34.17)$q$, 'P0001', 'no está en Chile');
-- La API no tiene permiso de escribir en solicitudes: el intento se rechaza.
select pruebas.debe_fallar('el cliente cambia el punto directo en la tabla',
  $q$update solicitudes set latitud = -33.4, longitud = -70.6 where id = pruebas.id('con_punto')$q$);
reset role;
select pruebas.exigir('el cliente no puede cambiar el punto después de contratar',
  (select latitud = -34.170812 from solicitudes where id = pruebas.id('con_punto')));

select pruebas.debe_fallar('ni siquiera la base acepta un punto fuera de Chile',
  $q$update solicitudes set latitud = 10, longitud = 10 where id = pruebas.id('con_punto')$q$, '23514');
select pruebas.debe_fallar('ni un punto a medias',
  $q$update solicitudes set longitud = null where id = pruebas.id('con_punto')$q$, '23514');

------------------------------------------------------------------------------------------------
-- 2. Quién ve el punto del cliente
set local role authenticated;
select pruebas.como(pruebas.id('cliente'));
select pruebas.exigir('el cliente ve el punto de su reserva', pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('admin_vet'));
select pruebas.exigir('VetMóvil lo ve antes de aceptar', pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('otro_cliente'));
select pruebas.exigir('otro cliente no lo ve', not pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('otro_prestador'));
select pruebas.exigir('otro prestador no lo ve', not pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('tecnico_vet'));
select pruebas.exigir('un técnico de VetMóvil sin asignar no lo ve', not pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('admin'));
select pruebas.exigir('el administrador de Walvo lo ve', pruebas.veo('con_punto'));
select pruebas.como(pruebas.id('admin_vet'));
select aceptar_solicitud(pruebas.id('con_punto'), pruebas.id('tecnico_vet'));
select pruebas.como(pruebas.id('tecnico_vet'));
select pruebas.exigir('el técnico asignado lo ve para llegar', pruebas.veo('con_punto'));
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.exigir('sin cuenta no se ve ningún punto', not exists (select 1 from solicitudes where latitud is not null));
reset role;

select pruebas.exigir('ninguna vista pública muestra latitud ni longitud',
  not exists (select 1 from information_schema.columns
               where table_schema = 'public' and column_name in ('latitud', 'longitud')
                 and table_name in ('prestadores_publicos', 'resenas_publicas', 'contrapartes', 'mi_equipo', 'horas_ocupadas',
                                    'catalogo_busqueda')));

------------------------------------------------------------------------------------------------
-- 3. Punto de partida del prestador
set local role authenticated;
select pruebas.como(pruebas.id('admin_vet'));
insert into prestador_ubicaciones (prestador_id, latitud, longitud, referencia, rendimiento_km_l)
values (pruebas.id('vetmovil'), -34.1806, -70.6514, 'Bodega en Machalí', 9.5);
select pruebas.exigir('VetMóvil guarda y lee su punto de partida',
  (select referencia = 'Bodega en Machalí' from prestador_ubicaciones where prestador_id = pruebas.id('vetmovil')));
insert into prestador_ubicaciones (prestador_id, latitud, longitud) values (pruebas.id('vetmovil'), -34.1, -70.7)
  on conflict (prestador_id) do update set latitud = excluded.latitud, longitud = excluded.longitud;
select pruebas.exigir('y lo cambia', (select latitud = -34.1 from prestador_ubicaciones where prestador_id = pruebas.id('vetmovil')));
select pruebas.debe_fallar('un punto de partida fuera de Chile',
  $q$update prestador_ubicaciones set latitud = 40.4, longitud = -3.7 where prestador_id = pruebas.id('vetmovil')$q$, '23514');
select pruebas.debe_fallar('un rendimiento imposible',
  $q$update prestador_ubicaciones set rendimiento_km_l = 500 where prestador_id = pruebas.id('vetmovil')$q$, '23514');
select pruebas.debe_fallar('VetMóvil guarda un punto de partida a nombre de otro prestador',
  $q$insert into prestador_ubicaciones (prestador_id, latitud, longitud) values (pruebas.id('otro_prestador_id'), -33.4, -70.6)$q$);

select pruebas.como(pruebas.id('otro_prestador'));
select pruebas.exigir('otro prestador no ve el punto de partida de VetMóvil',
  not exists (select 1 from prestador_ubicaciones where prestador_id = pruebas.id('vetmovil')));
update prestador_ubicaciones set latitud = -33.0 where prestador_id = pruebas.id('vetmovil');
select pruebas.como(pruebas.id('cliente'));
select pruebas.exigir('un cliente no lo ve', not exists (select 1 from prestador_ubicaciones));
select pruebas.como(pruebas.id('tecnico_vet'));
select pruebas.exigir('un técnico de la empresa no lo ve', not exists (select 1 from prestador_ubicaciones));
select pruebas.como(pruebas.id('admin'));
select pruebas.exigir('el administrador de Walvo sí lo ve',
  exists (select 1 from prestador_ubicaciones where prestador_id = pruebas.id('vetmovil')));
reset role;
select pruebas.exigir('otro prestador no lo pudo cambiar',
  (select latitud = -34.1 from prestador_ubicaciones where prestador_id = pruebas.id('vetmovil')));

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('sin cuenta no se lee la tabla de puntos de partida', $q$select * from prestador_ubicaciones$q$);
reset role;

\echo 'Pruebas del mapa: todas pasaron'
rollback;

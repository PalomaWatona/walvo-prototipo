-- Pruebas del precio diario de la bencina y de los valores del estimado del viaje (migración 20261214070000).
-- Corren dentro de una transacción que se deshace al final, así que no dejan cambios.
-- La API de la CNE no se llama: se prueba la lectura de su respuesta con estaciones de ejemplo.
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

-- Una estación como la entrega GET /api/v4/estaciones de la CNE.
create function pruebas.estacion(p_comuna text, p_precios jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('codigo', md5(random()::text), 'distribuidor', jsonb_build_object('marca', 'Prueba'),
    'ubicacion', jsonb_build_object('nombre_comuna', p_comuna, 'direccion', 'Calle 1', 'latitud', '-34.1', 'longitud', '-70.7'),
    'precios', p_precios)
$$;
create function pruebas.p93(p_precio text, p_codigo text default '93') returns jsonb language sql immutable as $$
  select jsonb_build_object(p_codigo, jsonb_build_object('precio', p_precio, 'unidad_cobro', '$/L',
    'fecha_actualizacion', '2026-12-14', 'hora_actualizacion', '08:00:00', 'tipo_atencion', 'Asistido'))
$$;
-- Respuesta de ejemplo: 2 estaciones en Rancagua (1.560 y 1.570), 1 en Machalí solo con autoservicio (1.580),
-- 2 en "ÑUÑOA" escrita en mayúsculas (1.490 y 1.510), 60 en Arica (1.600) y varias que se deben descartar.
create function pruebas.respuesta() returns jsonb language sql as $$
  select jsonb_agg(e) from (
    select pruebas.estacion('Rancagua', pruebas.p93('1560.000')) as e
    union all select pruebas.estacion('Rancagua', pruebas.p93('1570.000') || pruebas.p93('1500.000', 'A93'))
    union all select pruebas.estacion('Machali', pruebas.p93('1580.000', 'A93'))
    union all select pruebas.estacion('ÑUÑOA', pruebas.p93('1490'))
    union all select pruebas.estacion('ÑUÑOA', pruebas.p93('1510.5'))
    union all select pruebas.estacion('Arica', pruebas.p93('1600.000')) from generate_series(1, 60)
    union all select pruebas.estacion('Arica', pruebas.p93('abc'))                       -- precio que no es número
    union all select pruebas.estacion('Arica', pruebas.p93('99'))                        -- precio imposible
    union all select pruebas.estacion('Arica', pruebas.p93('1450.000', '95'))            -- sin bencina 93
    union all select pruebas.estacion('Arica', '{}'::jsonb)
    union all select '"no es una estación"'::jsonb) as t
$$;
create function pruebas.vigente(p_comuna text) returns record language sql stable as $$
  select v from precios_bencina_vigentes() v join comunas c on c.id = v.comuna_id where c.nombre = p_comuna
$$;
grant execute on all functions in schema pruebas to anon, authenticated;

create table pruebas.ids (clave text primary key, valor uuid);
grant select on pruebas.ids to anon, authenticated;
create function pruebas.id(p text) returns uuid language sql stable as $$ select valor from pruebas.ids where clave = p $$;
grant execute on function pruebas.id(text) to anon, authenticated;
insert into pruebas.ids select 'admin', id from usuarios where es_admin limit 1;
insert into pruebas.ids select 'cliente', id from usuarios where not es_admin limit 1;

------------------------------------------------------------------------------------------------
-- 1. Valores del estimado
select pruebas.exigir('el rendimiento por defecto es 10 km por litro y el factor de calle 1,3',
  (select rendimiento_km_l = 10 and factor_vial = 1.3 and precio_respaldo_clp = 1510 from config_viaje));
select pruebas.debe_fallar('una segunda fila de valores', $q$insert into config_viaje (id) values (false)$q$, '23514');
select pruebas.debe_fallar('un rendimiento por defecto imposible', $q$update config_viaje set rendimiento_km_l = 0$q$, '23514');

-- 2. Sin ninguna descarga: precio de respaldo, marcado desactualizado
select pruebas.exigir('sin descargas, las 8 comunas usan el precio de respaldo',
  (select count(*) = 8 and bool_and(alcance = 'respaldo' and precio_clp = 1510 and desactualizado and fecha is null)
     from precios_bencina_vigentes()));

-- 3. Lectura de la respuesta de la CNE
select pruebas.exigir('se leen 65 estaciones con bencina 93 y 4 comunas',
  (select estaciones = 65 and comunas = 4 from _guardar_precios_bencina(pruebas.respuesta())));
select pruebas.exigir('Rancagua usa el promedio de sus estaciones con la 93 atendida',
  (select precio_clp = 1565 and alcance = 'comuna' and estaciones = 2 and not desactualizado
     and fecha = (now() at time zone 'America/Santiago')::date
     from pruebas.vigente('Rancagua') as (comuna_id integer, precio_clp integer, fecha date, alcance text,
                                          estaciones integer, obtenido_en timestamptz, desactualizado boolean)));
select pruebas.exigir('Machalí usa la 93 de autoservicio si no hay atendida, y calza sin tilde',
  (select precio_clp = 1580 and alcance = 'comuna'
     from pruebas.vigente('Machalí') as (comuna_id integer, precio_clp integer, fecha date, alcance text,
                                         estaciones integer, obtenido_en timestamptz, desactualizado boolean)));
select pruebas.exigir('Ñuñoa calza aunque la CNE la escriba en mayúsculas, y el promedio se redondea',
  (select precio_clp = 1500 and estaciones = 2
     from pruebas.vigente('Ñuñoa') as (comuna_id integer, precio_clp integer, fecha date, alcance text,
                                       estaciones integer, obtenido_en timestamptz, desactualizado boolean)));
select pruebas.exigir('Graneros no tiene estaciones en la respuesta y usa el promedio del país',
  (select precio_clp = (select precio_clp from precios_bencina where comuna = '') and alcance = 'pais' and estaciones = 65
     from pruebas.vigente('Graneros') as (comuna_id integer, precio_clp integer, fecha date, alcance text,
                                          estaciones integer, obtenido_en timestamptz, desactualizado boolean)));
select pruebas.exigir('el promedio del país es el de las 65 estaciones válidas',
  (select precio_clp = round((1560 + 1570 + 1580 + 1490 + 1510.5 + 60 * 1600) / 65.0) from precios_bencina where comuna = ''));
select pruebas.exigir('Arica se guarda aunque no sea comuna de Walvo',
  exists (select 1 from precios_bencina where comuna = 'Arica' and comuna_id is null and precio_clp = 1600));

select pruebas.exigir('la misma descarga dos veces en el día no duplica',
  (select comunas = 4 from _guardar_precios_bencina(pruebas.respuesta()))
  and (select count(*) = 5 from precios_bencina));
select pruebas.debe_fallar('una respuesta con muy pocas estaciones',
  $q$select _guardar_precios_bencina((select jsonb_agg(pruebas.estacion('Rancagua', pruebas.p93('1500'))) from generate_series(1, 10)))$q$,
  'P0001', 'solo 10 estaciones');
select pruebas.debe_fallar('una respuesta que no es una lista',
  $q$select _guardar_precios_bencina('{"mensaje": "token vencido"}')$q$, 'P0001', 'no trae una lista');
select pruebas.exigir('también acepta la lista dentro de "data"',
  (select estaciones = 65 from _guardar_precios_bencina(jsonb_build_object('data', pruebas.respuesta()))));

select _guardar_precios_bencina(pruebas.respuesta(), (now() at time zone 'America/Santiago')::date - 200);
select _guardar_precios_bencina(pruebas.respuesta(), (now() at time zone 'America/Santiago')::date + 1);
select pruebas.exigir('al guardar un día nuevo se borra el de hace 200 días',
  not exists (select 1 from precios_bencina where fecha < (now() at time zone 'America/Santiago')::date - 120));
delete from precios_bencina where fecha > (now() at time zone 'America/Santiago')::date;

-- 4. Si la descarga falla, sigue el último precio guardado, marcado desactualizado
-- Vault simulado con credenciales: la descarga falla aquí porque no hay extensión http ni internet.
create schema vault;
create view vault.decrypted_secrets as
  select * from (values ('cne_email', 'prueba@walvo.test'), ('cne_password', 'clave')) as v (name, decrypted_secret);
select pruebas.exigir('una descarga fallida avisa que no se pudo',
  (select actualizar_precio_bencina() like 'No se pudo actualizar%'));
select pruebas.exigir('queda registrada y no borra el precio guardado',
  (select not ok from precios_bencina_actualizaciones order by id desc limit 1)
  and (select precio_clp = 1565 from precios_bencina_vigentes() where comuna_id = (select id from comunas where nombre = 'Rancagua')));
drop schema vault cascade;
select pruebas.exigir('sin credenciales en Vault avisa qué falta',
  (select actualizar_precio_bencina() like 'Faltan las credenciales%'));
select pruebas.exigir('y también queda registrado',
  (select count(*) = 2 and bool_and(not ok) from precios_bencina_actualizaciones));
update precios_bencina set obtenido_en = now() - interval '30 hours';
select pruebas.exigir('pasadas 26 horas sin descarga nueva, el precio se marca desactualizado',
  (select bool_and(desactualizado) and bool_or(alcance = 'comuna') and bool_and(alcance <> 'respaldo') from precios_bencina_vigentes()));
update config_viaje set horas_vigencia = 48;
select pruebas.exigir('las horas de vigencia se cambian en la base',
  (select not bool_or(desactualizado) from precios_bencina_vigentes()));

-- 5. Permisos
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.exigir('sin cuenta se leen los precios y los valores del estimado',
  (select count(*) = 8 from precios_bencina_vigentes()) and (select rendimiento_km_l = 10 from config_viaje));
select pruebas.debe_fallar('sin cuenta no se descarga', $q$select actualizar_precio_bencina()$q$);
select pruebas.debe_fallar('sin cuenta no se guardan precios', $q$select _guardar_precios_bencina('[]')$q$);
select pruebas.debe_fallar('sin cuenta no se escribe un precio',
  $q$insert into precios_bencina (fecha, comuna, precio_clp, estaciones) values (current_date, 'X', 1000, 1)$q$);
select pruebas.debe_fallar('sin cuenta no se cambian los valores', $q$update config_viaje set rendimiento_km_l = 20$q$);
select pruebas.debe_fallar('sin cuenta no se ve el registro de descargas', $q$select * from precios_bencina_actualizaciones$q$);
reset role;

set local role authenticated;
select pruebas.como(pruebas.id('cliente'));
select pruebas.debe_fallar('un cliente no descarga', $q$select actualizar_precio_bencina()$q$);
select pruebas.debe_fallar('un cliente no guarda precios', $q$select _guardar_precios_bencina('[]')$q$);
select pruebas.debe_fallar('un cliente no escribe un precio',
  $q$insert into precios_bencina (fecha, comuna, precio_clp, estaciones) values (current_date, 'X', 1000, 1)$q$);
update config_viaje set rendimiento_km_l = 20;
select pruebas.exigir('un cliente no cambia el rendimiento por defecto', (select rendimiento_km_l = 10 from config_viaje));
select pruebas.exigir('un cliente no ve el registro de descargas', not exists (select 1 from precios_bencina_actualizaciones));
select pruebas.como(pruebas.id('admin'));
update config_viaje set rendimiento_km_l = 11.5;
select pruebas.exigir('el administrador cambia el rendimiento por defecto', (select rendimiento_km_l = 11.5 from config_viaje));
select pruebas.exigir('el administrador ve el registro de descargas', (select count(*) = 2 from precios_bencina_actualizaciones));
reset role;

\echo 'Pruebas del precio de la bencina: todas pasaron'
rollback;

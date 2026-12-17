-- Pruebas de los permisos de escritura de la API (migración 20261214080000):
-- anon no escribe directo en ninguna tabla, authenticated escribe solo en la lista blanca de columnas
-- que usa la app, y lo que la app hace directo (reseña, servicio, documento, punto de partida, perfil)
-- sigue funcionando.
-- Corren dentro de una transacción que se deshace al final. Se corren con tests/sql/correr.sh.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

create function pruebas.debe_fallar(p_que text, p_sql text, p_estado text default '42501') returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA: % se ejecutó y debía fallar', p_que;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'FALLA:%' then raise; end if;
  if sqlstate <> p_estado then
    raise exception 'FALLA: % falló con % (%) y se esperaba %', p_que, sqlstate, sqlerrm, p_estado;
  end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.exigir(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok: %', p_que;
end $$;

grant execute on all functions in schema pruebas to anon, authenticated;

-- Quién es quién en el seed.
create table pruebas.datos as
select
  -- Una solicitud confirmada sin reseña: su cliente la puede reseñar.
  (select s.id from solicitudes s where s.estado in ('confirmado', 'garantia_vigente', 'cerrado')
      and not exists (select 1 from resenas r where r.solicitud_id = s.id) order by s.creado_en limit 1) as solicitud,
  -- Un prestador independiente aprobado, con su usuario y una de sus categorías.
  (select i.prestador_id from independientes i join prestadores p on p.id = i.prestador_id
     where p.estado_verificacion = 'aprobado' order by i.prestador_id limit 1) as prestador,
  (select u.id from usuarios u where u.es_admin limit 1) as admin;
alter table pruebas.datos add column cliente uuid, add column prestador_usuario uuid, add column categoria int;
update pruebas.datos d set
  cliente = (select cliente_id from solicitudes where id = d.solicitud),
  prestador_usuario = (select usuario_id from independientes where prestador_id = d.prestador),
  categoria = (select categoria_id from prestador_categorias where prestador_id = d.prestador order by categoria_id limit 1);
grant select on pruebas.datos to anon, authenticated;
select pruebas.exigir('el seed trae los datos para las pruebas', (select solicitud is not null and cliente is not null
  and prestador_usuario is not null and categoria is not null and admin is not null from pruebas.datos));

------------------------------------------------------------------------------------------------
-- 1. Catálogo: los permisos exactos.

-- anon no tiene ningún permiso de escritura, ni de tabla ni de columna, en ninguna tabla de public.
select pruebas.exigir('anon no escribe directo en ninguna tabla de public', not exists (
  select 1 from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'anon'
     and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')));
select pruebas.exigir('anon no escribe en ninguna columna de public', not exists (
  select 1 from information_schema.column_privileges
   where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE', 'REFERENCES')));

-- authenticated: ningún TRUNCATE, REFERENCES ni TRIGGER, y DELETE solo en el punto de partida.
select pruebas.exigir('authenticated no tiene TRUNCATE, REFERENCES ni TRIGGER', not exists (
  select 1 from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')));
select pruebas.exigir('authenticated borra directo solo su punto de partida', (
  select array_agg(table_name::text order by table_name) from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'DELETE') = array['prestador_ubicaciones']);
select pruebas.exigir('authenticated no tiene INSERT ni UPDATE de tabla completa', not exists (
  select 1 from information_schema.table_privileges
   where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')));

-- Columnas que authenticated puede escribir: exactamente la lista blanca de la migración.
create temp table esperado (tabla text, permiso text, columna text);
insert into esperado
select 'usuarios', 'UPDATE', unnest(array['nombre', 'telefono', 'foto_url', 'comuna_habitual_id'])
union all select 'servicios', 'INSERT', unnest(array['prestador_id', 'categoria_id', 'nombre', 'incluye', 'precio_clp', 'unidad', 'duracion_min', 'activo', 'urgencia'])
union all select 'servicios', 'UPDATE', unnest(array['categoria_id', 'nombre', 'incluye', 'precio_clp', 'unidad', 'duracion_min', 'activo', 'urgencia'])
union all select 'resenas', 'INSERT', unnest(array['solicitud_id', 'autor_id', 'puntaje', 'comentario', 'fotos'])
union all select 'documentos', 'INSERT', unnest(array['prestador_id', 'tipo', 'archivo_path'])
union all select 'prestador_ubicaciones', 'INSERT', unnest(array['prestador_id', 'latitud', 'longitud', 'referencia', 'rendimiento_km_l'])
union all select 'prestador_ubicaciones', 'UPDATE', unnest(array['prestador_id', 'latitud', 'longitud', 'referencia', 'rendimiento_km_l'])
union all select 'config_viaje', 'UPDATE', unnest(array['rendimiento_km_l', 'factor_vial', 'precio_respaldo_clp', 'fuente_respaldo', 'horas_vigencia']);
create temp table actual as
select table_name::text as tabla, privilege_type::text as permiso, column_name::text as columna
  from information_schema.column_privileges
 where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE');
select pruebas.exigir('authenticated escribe solo las columnas de la lista blanca',
  not exists (select * from actual except select * from esperado));
select pruebas.exigir('authenticated conserva todas las columnas que la app escribe',
  not exists (select * from esperado except select * from actual));

-- Una tabla nueva de public parte con SELECT para la API, pero sin escritura.
create table public.tabla_de_prueba_permisos (id int);
select pruebas.exigir('una tabla nueva se puede leer', has_table_privilege('anon', 'public.tabla_de_prueba_permisos', 'SELECT')
  and has_table_privilege('authenticated', 'public.tabla_de_prueba_permisos', 'SELECT'));
select pruebas.exigir('una tabla nueva no se puede escribir desde la API', not exists (
  select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
   where has_table_privilege(r, 'public.tabla_de_prueba_permisos', p)));
select pruebas.exigir('service_role sí escribe en una tabla nueva',
  has_table_privilege('service_role', 'public.tabla_de_prueba_permisos', 'INSERT'));
drop table public.tabla_de_prueba_permisos;

------------------------------------------------------------------------------------------------
-- 2. Sin cuenta (anon): todo intento de escritura directa se rechaza por permisos, antes de RLS.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('anon crea una solicitud', $q$insert into solicitudes (cliente_id) values (gen_random_uuid())$q$);
select pruebas.debe_fallar('anon cambia solicitudes', $q$update solicitudes set precio_clp = 1$q$);
select pruebas.debe_fallar('anon borra pagos', $q$delete from pagos$q$);
select pruebas.debe_fallar('anon vacía garantías con TRUNCATE', $q$truncate garantias$q$);
select pruebas.debe_fallar('anon crea una categoría', $q$insert into categorias (nombre, slug) values ('X', 'x')$q$);
select pruebas.debe_fallar('anon aprueba un prestador', $q$update prestadores set estado_verificacion = 'aprobado'$q$);
select pruebas.debe_fallar('anon escribe un mensaje directo', $q$insert into mensajes (solicitud_id) values (gen_random_uuid())$q$);
select pruebas.debe_fallar('anon escribe una reseña', $q$insert into resenas (solicitud_id, autor_id, puntaje) values (gen_random_uuid(), gen_random_uuid(), 5)$q$);
select pruebas.debe_fallar('anon cambia usuarios', $q$update usuarios set nombre = 'X'$q$);
reset role;

------------------------------------------------------------------------------------------------
-- 3. Cliente con cuenta.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select cliente from pruebas.datos), 'role', 'authenticated')::text, true);

select pruebas.debe_fallar('cliente cambia el precio de su solicitud', $q$update solicitudes set precio_clp = 1$q$);
select pruebas.debe_fallar('cliente borra su solicitud', $q$delete from solicitudes$q$);
select pruebas.debe_fallar('cliente cambia su pago', $q$update pagos set monto_clp = 1$q$);
select pruebas.debe_fallar('cliente borra su garantía', $q$delete from garantias$q$);
select pruebas.debe_fallar('cliente vacía mensajes con TRUNCATE', $q$truncate mensajes$q$);
select pruebas.debe_fallar('cliente se hace administrador', $q$update usuarios set es_admin = true where id = auth.uid()$q$);
select pruebas.debe_fallar('cliente borra su cuenta de usuarios', $q$delete from usuarios where id = auth.uid()$q$);
select pruebas.debe_fallar('cliente publica una reseña oculta o con otra fecha',
  format('insert into resenas (solicitud_id, autor_id, puntaje, visible) values (%L, auth.uid(), 5, false)', (select solicitud from pruebas.datos)));
select pruebas.debe_fallar('cliente edita una reseña', $q$update resenas set puntaje = 1$q$);
select pruebas.debe_fallar('cliente borra reseñas', $q$delete from resenas$q$);

-- Lo que la app hace directo sigue funcionando.
update usuarios set nombre = nombre || ' (prueba)' where id = auth.uid();
select pruebas.exigir('cliente cambia su nombre', (select nombre like '% (prueba)' from usuarios where id = auth.uid()));
insert into resenas (solicitud_id, autor_id, puntaje, comentario)
values ((select solicitud from pruebas.datos), auth.uid(), 5, 'Prueba de permisos');
reset role;
select pruebas.exigir('cliente reseña su servicio confirmado', exists (
  select 1 from resenas where solicitud_id = (select solicitud from pruebas.datos) and comentario = 'Prueba de permisos' and visible));

------------------------------------------------------------------------------------------------
-- 4. Prestador aprobado: publica, pausa y edita sus servicios, pero no toca estados ni plata.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select prestador_usuario from pruebas.datos), 'role', 'authenticated')::text, true);

insert into servicios (prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo)
values ((select prestador from pruebas.datos), (select categoria from pruebas.datos), 'Servicio de prueba de permisos',
        'Algo', 15000, 'servicio', 60, false);
update servicios set activo = true, precio_clp = 16000 where nombre = 'Servicio de prueba de permisos';
select pruebas.exigir('prestador crea y publica su servicio', exists (
  select 1 from servicios where nombre = 'Servicio de prueba de permisos' and activo and precio_clp = 16000));
-- Editar el servicio desde su vista: lo mismo que manda editarServicio en js/datos.js.
update servicios set nombre = 'Servicio de prueba de permisos (editado)', incluye = E'Uno\nDos', precio_clp = 17000,
       unidad = 'unidad', duracion_min = 90
 where nombre = 'Servicio de prueba de permisos';
select pruebas.exigir('prestador edita nombre, incluye, precio, unidad y duración de su servicio', exists (
  select 1 from servicios where nombre = 'Servicio de prueba de permisos (editado)' and incluye = E'Uno\nDos'
     and precio_clp = 17000 and unidad = 'unidad' and duracion_min = 90));
update servicios set nombre = 'Servicio de prueba de permisos' where nombre = 'Servicio de prueba de permisos (editado)';
-- Un servicio de otro prestador: la política no deja tocar ninguna fila (la app lo avisa como error).
with editados as (
  update servicios set nombre = 'Editado por otro prestador', precio_clp = 1000
   where prestador_id <> (select prestador from pruebas.datos) returning 1)
select pruebas.exigir('prestador no edita servicios de otro prestador', count(*) = 0) from editados;
select pruebas.debe_fallar('prestador cambia de dueño un servicio',
  $q$update servicios set prestador_id = gen_random_uuid() where nombre = 'Servicio de prueba de permisos'$q$);
select pruebas.debe_fallar('prestador borra un servicio', $q$delete from servicios where nombre = 'Servicio de prueba de permisos'$q$);
reset role;
select pruebas.exigir('los servicios de otros prestadores quedan como estaban', not exists (
  select 1 from servicios where nombre = 'Editado por otro prestador')
  and exists (select 1 from servicios where prestador_id <> (select prestador from pruebas.datos) and activo));
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select prestador_usuario from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.debe_fallar('prestador se aprueba solo', $q$update prestadores set estado_verificacion = 'aprobado'$q$);
select pruebas.debe_fallar('prestador cambia su calificación', $q$update prestadores set calificacion_prom = 5$q$);
select pruebas.debe_fallar('prestador cambia una liquidación', $q$update liquidaciones set monto_clp = 1$q$);
select pruebas.debe_fallar('prestador se agrega una comuna directo', $q$insert into cobertura (prestador_id, comuna_id) values (gen_random_uuid(), 1)$q$);
select pruebas.debe_fallar('prestador cambia el estado de una solicitud', $q$update solicitudes set estado = 'confirmado'$q$);
select pruebas.debe_fallar('prestador cambia el cargo de servicio', $q$update configuracion set cargo_servicio_clp = 0$q$);
select pruebas.debe_fallar('prestador cambia el precio de la bencina', $q$update precios_bencina set precio_clp = 1$q$);
reset role;

-- Un prestador que todavía está pendiente sube sus documentos, pero no los marca aprobados.
update prestadores set estado_verificacion = 'pendiente' where id = (select prestador from pruebas.datos);
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select prestador_usuario from pruebas.datos), 'role', 'authenticated')::text, true);
insert into documentos (prestador_id, tipo, archivo_path)
values ((select prestador from pruebas.datos), 'prueba_permisos', (select prestador from pruebas.datos) || '/cedula-prueba.pdf');
select pruebas.debe_fallar('prestador sube un documento ya aprobado',
  format('insert into documentos (prestador_id, tipo, archivo_path, estado) values (%L, %L, %L, %L)',
         (select prestador from pruebas.datos), 'cedula', 'x.pdf', 'aprobado'));
select pruebas.debe_fallar('prestador aprueba su documento', $q$update documentos set estado = 'aprobado'$q$);
reset role;
select pruebas.exigir('prestador pendiente sube su documento', exists (
  select 1 from documentos where archivo_path like '%/cedula-prueba.pdf' and estado = 'pendiente'));

------------------------------------------------------------------------------------------------
-- 5. El administrador tampoco escribe directo: lo hace por las funciones de la base.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select admin from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.debe_fallar('el administrador cambia una solicitud directo', $q$update solicitudes set estado = 'cerrado'$q$);
select pruebas.debe_fallar('el administrador cambia el cargo de servicio desde la API', $q$update configuracion set cargo_servicio_clp = 0$q$);
reset role;

rollback;
\echo 'Pruebas de los permisos de escritura: todas pasaron'

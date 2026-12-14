-- Pruebas de seguridad de la base: las vistas son de solo lectura, nadie lee el código de
-- confirmación cifrado, confirmar_codigo bloquea al quinto código equivocado y solo un
-- administrador reinicia esos intentos.
-- Corren dentro de una transacción que se deshace al final, así que no dejan cambios.
-- Se corren con tests/sql/correr.sh (Postgres local con el seed cargado). Cualquier falla detiene el script.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

-- Corre una sentencia con el rol y la sesión de quien llama y exige que falle con el código de error dado.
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

create function pruebas.cuantas(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') q' into n;
  return n;
end $$;

create function pruebas.exigir(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok: %', p_que;
end $$;

grant execute on all functions in schema pruebas to anon, authenticated;

-- Sesiones: Pedro Díaz (cliente) y la persona que atiende la solicitud de prueba.
create table pruebas.datos as
select s.id as solicitud, c.codigo,
       coalesce(s.tecnico_id,
                (select i.usuario_id from independientes i where i.prestador_id = s.prestador_id),
                (select m.usuario_id from empresa_miembros m
                  where m.empresa_id = s.prestador_id and m.activo and m.rol = 'administrador' limit 1)) as prestador_usuario,
       s.cliente_id,
       (select u.id from usuarios u where u.es_admin limit 1) as admin
  from solicitudes s join codigos_confirmacion c on c.solicitud_id = s.id
 where s.codigo_conf_hash is not null
 order by s.creado_en desc limit 1;
grant select on pruebas.datos to anon, authenticated;

-- La solicitud de prueba queda en curso y sin intentos (se deshace al final).
update solicitudes set estado = 'en_curso', intentos_codigo = 0 where id = (select solicitud from pruebas.datos);

------------------------------------------------------------------------------------------------
-- 1. Sin cuenta (anon)
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select pruebas.debe_fallar('anon cambia prestadores_publicos',
  $q$update prestadores_publicos set calificacion_prom = 1$q$);
select pruebas.debe_fallar('anon crea un prestador aprobado por prestadores_publicos',
  $q$insert into prestadores_publicos (id, tipo, rut, nombre_visible, estado_verificacion)
     values (gen_random_uuid(), 'independiente', '99.999.990-K', 'Falso', 'aprobado')$q$);
select pruebas.debe_fallar('anon borra por prestadores_publicos', $q$delete from prestadores_publicos$q$);
select pruebas.debe_fallar('anon lee el código cifrado', $q$select codigo_conf_hash from solicitudes$q$);

-- Lo que la página pública necesita sigue funcionando.
select pruebas.exigir('anon ve prestadores aprobados', pruebas.cuantas('select * from prestadores_publicos') > 0);
select pruebas.exigir('anon ve reseñas', pruebas.cuantas('select * from resenas_publicas') > 0);
select pruebas.exigir('anon ve horas ocupadas', pruebas.cuantas('select * from horas_ocupadas') > 0);
select pruebas.exigir('anon ve el catálogo', pruebas.cuantas('select * from servicios') > 0);
select pruebas.exigir('anon ve la búsqueda', pruebas.cuantas('select * from catalogo_busqueda') > 0);
select pruebas.exigir('anon no ve solicitudes', pruebas.cuantas('select id, estado from solicitudes') = 0);
select pruebas.exigir('anon no ve pagos', pruebas.cuantas('select * from pagos') = 0);
reset role;

------------------------------------------------------------------------------------------------
-- 2. Cliente con cuenta
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select cliente_id from pruebas.datos), 'role', 'authenticated')::text, true);

select pruebas.debe_fallar('cliente cambia el nombre de otras personas por contrapartes',
  $q$update contrapartes set nombre = 'Cambiado' where id <> auth.uid()$q$);
select pruebas.debe_fallar('cliente lee el código cifrado', $q$select codigo_conf_hash from solicitudes$q$);
select pruebas.debe_fallar('cliente pide todas las columnas de solicitudes', $q$select * from solicitudes$q$);

-- La consulta de la app (js/datos.js) sigue funcionando y el cliente ve su código.
select pruebas.exigir('cliente lee sus solicitudes con las columnas de la app', pruebas.cuantas($q$
  select id, numero, cliente_id, servicio_id, prestador_id, tecnico_id, comuna_id, direccion, indicaciones,
         inicio_programado, estado, precio_clp, acepta_antes_de, creado_en, cargo_cancelacion_clp
    from solicitudes$q$) > 0);
select pruebas.exigir('cliente ve el código de su solicitud', pruebas.cuantas($q$
  select codigo from codigos_confirmacion where solicitud_id = (select solicitud from pruebas.datos)$q$) = 1);
select pruebas.exigir('cliente ve nombres en contrapartes', pruebas.cuantas('select * from contrapartes') > 0);
select pruebas.exigir('cliente ve sus pagos', pruebas.cuantas('select * from pagos') > 0);
reset role;

------------------------------------------------------------------------------------------------
-- 3. Prestador: no lee el cifrado y tiene 5 intentos
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select prestador_usuario from pruebas.datos), 'role', 'authenticated')::text, true);

select pruebas.debe_fallar('prestador lee el código cifrado', $q$select codigo_conf_hash from solicitudes$q$);
select pruebas.exigir('prestador no ve el código en claro', pruebas.cuantas($q$
  select codigo from codigos_confirmacion where solicitud_id = (select solicitud from pruebas.datos)$q$) = 0);
select pruebas.exigir('prestador ve la solicitud', pruebas.cuantas($q$
  select id, intentos_codigo from solicitudes where id = (select solicitud from pruebas.datos)$q$) = 1);

-- Cinco códigos equivocados: cada uno responde «no» y suma un intento.
do $$
declare
  d pruebas.datos := (select d from pruebas.datos d);
  malo text := case when d.codigo = '0000' then '0001' else '0000' end;
  i int;
begin
  for i in 1..5 loop
    perform pruebas.exigir(format('intento %s equivocado responde que no', i), confirmar_codigo(d.solicitud, malo) = false);
  end loop;
  perform pruebas.exigir('van 5 intentos',
    (select intentos_codigo from solicitudes where id = d.solicitud) = 5);
end $$;

-- Al sexto, incluso el código correcto queda rechazado y el servicio sigue en curso.
select pruebas.debe_fallar('el código correcto después de 5 errores',
  format('select confirmar_codigo(%L, %L)', (select solicitud from pruebas.datos), (select codigo from pruebas.datos)), 'P0001');
select pruebas.exigir('el servicio sigue en curso', (select estado::text from solicitudes
  where id = (select solicitud from pruebas.datos)) = 'en_curso');

-- El contador no se puede bajar desde la API: la API no tiene permiso de escribir en solicitudes.
select pruebas.debe_fallar('prestador reinicia los intentos directo en la tabla',
  format('update solicitudes set intentos_codigo = 0 where id = %L', (select solicitud from pruebas.datos)));

-- 4. Solo un administrador reinicia los intentos, y con eso el mismo código vuelve a servir.
select pruebas.debe_fallar('el prestador reinicia sus propios intentos',
  format('select reiniciar_intentos_codigo(%L)', (select solicitud from pruebas.datos)), 'P0001');
reset role;

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select cliente_id from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.debe_fallar('el cliente reinicia los intentos',
  format('select reiniciar_intentos_codigo(%L)', (select solicitud from pruebas.datos)), 'P0001');
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('alguien sin cuenta reinicia los intentos',
  format('select reiniciar_intentos_codigo(%L)', (select solicitud from pruebas.datos)));
reset role;

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select admin from pruebas.datos), 'role', 'authenticated')::text, true);
select reiniciar_intentos_codigo((select solicitud from pruebas.datos));
select pruebas.exigir('el administrador reinicia los intentos a 0',
  (select intentos_codigo from solicitudes where id = (select solicitud from pruebas.datos)) = 0);
select pruebas.exigir('el reinicio queda en el historial', exists (
  select 1 from solicitud_eventos where solicitud_id = (select solicitud from pruebas.datos)
     and nota like 'Un administrador de Walvo reinició los intentos%(había 5 fallidos).'));
select pruebas.debe_fallar('reiniciar un servicio sin intentos fallidos',
  format('select reiniciar_intentos_codigo(%L)', (select solicitud from pruebas.datos)), 'P0001');
reset role;

-- Después del reinicio, el prestador tiene otros 5 intentos: con 4 errores más, el mismo código confirma.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select prestador_usuario from pruebas.datos), 'role', 'authenticated')::text, true);
do $$
declare
  d pruebas.datos := (select d from pruebas.datos d);
  malo text := case when d.codigo = '0000' then '0001' else '0000' end;
begin
  for i in 1..4 loop perform confirmar_codigo(d.solicitud, malo); end loop;
  perform pruebas.exigir('con 4 errores después del reinicio el mismo código confirma', confirmar_codigo(d.solicitud, d.codigo));
end $$;
reset role;
select pruebas.exigir('queda en garantía', (select estado::text from solicitudes
  where id = (select solicitud from pruebas.datos)) = 'garantia_vigente');

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select admin from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.debe_fallar('reiniciar un servicio que ya no está en curso',
  format('select reiniciar_intentos_codigo(%L)', (select solicitud from pruebas.datos)), 'P0001');
reset role;

-- 5. Ninguna vista del esquema public tiene permisos de escritura para la API, aunque hoy Postgres
--    no pueda escribir en ella (por ejemplo las que unen tablas). Revisa también las que se creen después.
select pruebas.exigir('ninguna vista tiene permisos de escritura para anon o authenticated', not exists (
  select 1 from information_schema.role_table_grants g
    join pg_class c on c.relname = g.table_name join pg_namespace n on n.oid = c.relnamespace and n.nspname = g.table_schema
   where g.table_schema = 'public' and c.relkind in ('v', 'm')
     and g.grantee in ('anon', 'authenticated') and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')));
select pruebas.exigir('nadie de la API puede leer codigo_conf_hash', not exists (
  select 1 from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'solicitudes' and column_name = 'codigo_conf_hash' and privilege_type = 'SELECT'
     and grantee in ('anon', 'authenticated')));
select pruebas.exigir('todas las demás columnas de solicitudes se pueden leer', not exists (
  select 1 from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'solicitudes' and c.column_name <> 'codigo_conf_hash'
     and not exists (select 1 from information_schema.column_privileges p
                      where p.table_schema = 'public' and p.table_name = 'solicitudes' and p.column_name = c.column_name
                        and p.grantee = 'authenticated' and p.privilege_type = 'SELECT')));

rollback;
\echo 'Pruebas de seguridad de la base: todas pasaron'

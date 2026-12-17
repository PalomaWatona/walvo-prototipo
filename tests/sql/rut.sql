-- Pruebas de quién ve el RUT de los prestadores (migración 20261217000000):
-- sin cuenta nadie lo ve, ni en la tabla ni en prestadores_publicos; con cuenta lo ven solo el propio
-- prestador, un administrador y el cliente que tiene una solicitud con ese prestador. El catálogo,
-- la ficha y el perfil siguen funcionando.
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

create function pruebas.como(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true)
$$;

grant execute on all functions in schema pruebas to anon, authenticated;

-- Quién es quién en el seed: un prestador independiente aprobado con al menos una solicitud, el cliente
-- de esa solicitud, otro cliente sin solicitudes con ese prestador y un administrador.
create table pruebas.datos as
select s.prestador_id as prestador, s.cliente_id as cliente,
       (select i.usuario_id from independientes i where i.prestador_id = s.prestador_id) as prestador_usuario,
       (select u.id from usuarios u
         where not u.es_admin
           and not exists (select 1 from solicitudes x where x.cliente_id = u.id and x.prestador_id = s.prestador_id)
           and not exists (select 1 from independientes i where i.usuario_id = u.id)
           and not exists (select 1 from empresa_miembros m where m.usuario_id = u.id)
         order by u.id limit 1) as otro,
       (select u.id from usuarios u where u.es_admin limit 1) as admin
  from solicitudes s
  join independientes i on i.prestador_id = s.prestador_id
  join prestadores p on p.id = s.prestador_id and p.estado_verificacion = 'aprobado'
 order by s.creado_en limit 1;
grant select on pruebas.datos to anon, authenticated;
select pruebas.exigir('el seed trae los datos para las pruebas', (select prestador is not null and cliente is not null
  and prestador_usuario is not null and otro is not null and admin is not null from pruebas.datos));

------------------------------------------------------------------------------------------------
-- 1. Sin cuenta (anon)
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select pruebas.debe_fallar('anon lee el RUT en la tabla prestadores', $q$select rut from prestadores$q$);
select pruebas.debe_fallar('anon lee la tabla prestadores con select *', $q$select * from prestadores$q$);
select pruebas.debe_fallar('anon lee la comisión de un prestador', $q$select comision_pct from prestadores$q$);
select pruebas.debe_fallar('anon filtra prestadores por RUT', $q$select id from prestadores where rut like '1%'$q$);
select pruebas.exigir('anon no ve ningún RUT en prestadores_publicos',
  (select count(*) = 0 from prestadores_publicos where rut is not null));

-- Lo que la página pública usa sigue funcionando.
select pruebas.exigir('anon ve los prestadores aprobados con nombre, comunas y categorías',
  (select count(*) > 0 and bool_and(nombre_visible is not null and estado_verificacion = 'aprobado'
                                     and comunas is not null and categorias is not null)
     from prestadores_publicos));
select pruebas.exigir('anon lee las columnas públicas de la tabla prestadores',
  (select count(*) > 0 from (select id, tipo, nombre_visible, calificacion_prom, n_resenas, estado_verificacion from prestadores) q));
select pruebas.exigir('anon ve el catálogo de servicios', (select count(*) > 0 from servicios));
select pruebas.exigir('anon ve la búsqueda del catálogo', (select count(*) > 0 from catalogo_busqueda));
select pruebas.exigir('anon ve las reseñas', (select count(*) > 0 from resenas_publicas));
reset role;

------------------------------------------------------------------------------------------------
-- 2. Con cuenta, sin solicitudes con ese prestador
set local role authenticated;
select pruebas.como((select otro from pruebas.datos));
select pruebas.debe_fallar('un cliente cualquiera lee el RUT en la tabla', $q$select rut from prestadores$q$);
select pruebas.exigir('un cliente cualquiera no ve el RUT de ese prestador',
  (select rut is null from prestadores_publicos where id = (select prestador from pruebas.datos)));
select pruebas.exigir('un cliente cualquiera sí ve al prestador en el catálogo',
  (select count(*) = 1 from prestadores_publicos where id = (select prestador from pruebas.datos)));

-- 3. El cliente que tiene una solicitud con ese prestador
select pruebas.como((select cliente from pruebas.datos));
select pruebas.exigir('el cliente con una solicitud ve el RUT de su prestador',
  (select rut is not null from prestadores_publicos where id = (select prestador from pruebas.datos)));
select pruebas.exigir('el cliente no ve el RUT de prestadores con los que no tiene solicitudes',
  (select count(*) = 0 from prestadores_publicos p where p.rut is not null
      and not exists (select 1 from solicitudes s where s.prestador_id = p.id)));

-- 4. El propio prestador
select pruebas.como((select prestador_usuario from pruebas.datos));
select pruebas.exigir('el prestador ve su propio RUT',
  (select rut is not null from prestadores_publicos where id = (select prestador from pruebas.datos)));
select pruebas.exigir('el prestador no ve el RUT de otros prestadores',
  (select count(*) = 0 from prestadores_publicos where rut is not null and id <> (select prestador from pruebas.datos)));

-- 5. Administrador de Walvo
select pruebas.como((select admin from pruebas.datos));
select pruebas.exigir('el administrador ve el RUT de todos los prestadores',
  (select count(*) > 0 and bool_and(rut is not null) from prestadores_publicos));
reset role;

------------------------------------------------------------------------------------------------
-- 6. La vista sigue siendo de solo lectura.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('anon cambia prestadores_publicos', $q$update prestadores_publicos set nombre_visible = 'x'$q$);
reset role;

rollback;

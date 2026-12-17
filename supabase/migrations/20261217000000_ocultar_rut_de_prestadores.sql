-- Walvo: el RUT de los prestadores deja de ser público.
--
-- Hasta ahora cualquiera, incluso sin cuenta, leía el RUT de los prestadores aprobados por dos caminos:
--   a) la tabla prestadores (la política prestadores_lectura muestra los aprobados y la API tenía
--      permiso de lectura sobre todas sus columnas), y
--   b) la vista prestadores_publicos, que corre con los permisos de su dueño y traía la columna rut.
-- Para un prestador que es persona natural, el RUT es su número de cédula. La revisión de los términos
-- (sección 18.4) dice que el cliente ve el RUT de quien lo atiende, no cualquier visitante.
--
-- Desde ahora el RUT lo ven solo:
--   - el propio prestador (independiente o administrador de la empresa),
--   - un administrador de Walvo, y
--   - el cliente que tiene o tuvo una solicitud con ese prestador.
-- Para todos los demás, prestadores_publicos.rut viene vacío (null). El catálogo, la ficha del servicio
-- y el perfil del prestador siguen funcionando igual: no usan el RUT.
--
-- 1. Tabla prestadores: la API lee columna por columna y rut no está en la lista.
--    También quedan fuera comision_pct y cuenta_pasarela_id, que la app no lee desde el navegador
--    (las funciones del servidor son SECURITY DEFINER y las Edge Functions usan service_role).
--    Las políticas de otras tablas que consultan prestadores con los permisos de quien llama solo
--    usan id y estado_verificacion, que siguen en la lista.
--    Si se agrega una columna a prestadores que la app deba leer, hay que darle permiso aquí mismo.
revoke select on public.prestadores from anon, authenticated;
grant select (id, tipo, nombre_visible, descripcion, estado_verificacion, calificacion_prom, n_resenas, creado_en)
  on public.prestadores to anon, authenticated;

-- 2. Vista prestadores_publicos: mismas columnas y en el mismo orden (por eso basta con
--    create or replace y se conservan sus permisos), pero rut solo para quien puede verlo.
--    auth.uid() es null sin cuenta, así que anon nunca cumple la condición del cliente.
--    Las funciones de una vista se ejecutan con los permisos de quien consulta, no del dueño: por eso
--    aquí se usan privado.mis_prestadores() y privado.es_admin(), que anon puede ejecutar
--    (20261213150000). Las de public no las ejecuta anon y la consulta fallaría sin cuenta.
create or replace view public.prestadores_publicos with (security_barrier) as
select p.id, p.tipo,
       case when p.id in (select privado.mis_prestadores())
              or privado.es_admin()
              or exists (select 1 from solicitudes s
                          where s.prestador_id = p.id and s.cliente_id = auth.uid())
            then p.rut end as rut,
       p.nombre_visible, p.descripcion,
       p.calificacion_prom, p.n_resenas, p.estado_verificacion, p.creado_en,
       extract(year from p.creado_en)::int as desde,
       coalesce((select array_agg(c.comuna_id order by c.comuna_id) from cobertura c where c.prestador_id = p.id), '{}') as comunas,
       coalesce((select array_agg(pc.categoria_id order by pc.categoria_id) from prestador_categorias pc where pc.prestador_id = p.id), '{}') as categorias,
       (select count(*) from empresa_miembros m where m.empresa_id = p.id and m.activo and m.rol = 'tecnico')::int as n_tecnicos
  from prestadores p
 where p.estado_verificacion = 'aprobado' or p.id in (select privado.mis_prestadores()) or privado.es_admin();

-- La vista sigue siendo de solo lectura (20261214000000). create or replace conserva los permisos,
-- pero se repite el revoke por si alguna vez se recrea con drop.
revoke insert, update, delete, truncate, references, trigger on public.prestadores_publicos from anon, authenticated;
grant select on public.prestadores_publicos to anon, authenticated;

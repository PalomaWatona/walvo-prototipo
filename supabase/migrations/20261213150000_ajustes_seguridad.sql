-- Ajustes que pidió el revisor de seguridad de Supabase (Database Advisors).
--
-- 1. es_admin() y mis_prestadores() eran funciones SECURITY DEFINER del esquema public, así que
--    cualquiera sin sesión podía llamarlas por la API (/rest/v1/rpc/...). No se les puede quitar
--    el permiso a anon sin más, porque las políticas RLS del catálogo público las usan también
--    para visitantes. Por eso pasan a un esquema "privado" que la API no expone: las políticas
--    y las vistas siguen apuntando a ellas solas (Postgres las guarda por identificador, no por
--    nombre). En public quedan dos funciones con el mismo nombre que solo llaman a las privadas,
--    para el resto de las funciones y para la llamada rpc('mis_prestadores') del navegador, y
--    esas solo las puede ejecutar quien tiene sesión.
-- 2. Los triggers completar_solicitud() y tocar_solicitud() quedan con search_path fijo.

create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated, service_role;

alter function public.es_admin() set schema privado;
alter function public.mis_prestadores() set schema privado;

revoke execute on function privado.es_admin(), privado.mis_prestadores() from public;
grant execute on function privado.es_admin(), privado.mis_prestadores() to anon, authenticated, service_role;

create function public.es_admin() returns boolean
language sql stable security invoker set search_path = '' as $$
  select privado.es_admin()
$$;

create function public.mis_prestadores() returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select privado.mis_prestadores()
$$;

revoke execute on function public.es_admin(), public.mis_prestadores() from public, anon;
grant execute on function public.es_admin(), public.mis_prestadores() to authenticated, service_role;

alter function public.completar_solicitud() set search_path = public;
alter function public.tocar_solicitud() set search_path = public;

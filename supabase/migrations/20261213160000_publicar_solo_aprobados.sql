-- Walvo: solo los profesionales aprobados publican servicios.
--
-- Una misma persona entra con un solo correo y elige al iniciar sesión si entra como cliente
-- (para contratar) o como profesional (para ofrecer). Esa elección separa las pantallas; la base
-- no la necesita, porque las reglas que importan dependen de lo que la cuenta es, no de la vista:
--   1. Cualquier cuenta puede postular como profesional, pero un administrador de Walvo revisa
--      la postulación antes de que pueda publicar.
--   2. Solo un prestador aprobado puede crear o editar servicios, y solo en las categorías que
--      declaró al postular y que el administrador revisó. Antes bastaba con ser dueño del
--      prestador, aunque estuviera pendiente o rechazado.
--   3. Nadie contrata sus propios servicios (ya lo impedía contratar()).
-- Las reglas viven en la base (RLS), no solo en la interfaz: valen igual si alguien llama a la
-- API directamente con la clave pública.
--
-- Datos existentes: no cambia ninguno. Hoy no hay servicios de prestadores sin aprobar ni fuera
-- de sus categorías.

create function privado.puede_publicar(p_prestador uuid, p_categoria smallint) returns boolean
language sql stable security definer set search_path = public as $$
  select p_prestador in (select privado.mis_prestadores())
     and exists (select 1 from prestadores p where p.id = p_prestador and p.estado_verificacion = 'aprobado')
     and exists (select 1 from prestador_categorias pc where pc.prestador_id = p_prestador and pc.categoria_id = p_categoria)
$$;
revoke execute on function privado.puede_publicar(uuid, smallint) from public;
grant execute on function privado.puede_publicar(uuid, smallint) to authenticated, service_role;

drop policy servicios_alta on servicios;
drop policy servicios_edicion on servicios;

create policy servicios_alta on servicios for insert to authenticated
  with check (privado.puede_publicar(prestador_id, categoria_id));
create policy servicios_edicion on servicios for update to authenticated
  using (privado.puede_publicar(prestador_id, categoria_id))
  with check (privado.puede_publicar(prestador_id, categoria_id));

-- El prestador edita el contenido y si está activo; el id, el prestador y la búsqueda los maneja la base.
revoke insert, update on servicios from anon, authenticated;
grant insert (prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo) on servicios to authenticated;
grant update (categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo) on servicios to authenticated;

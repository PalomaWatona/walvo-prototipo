-- Cierra los permisos de escritura que sobraban (hallazgo 10 de la auditoría).
--
-- Supabase les da a anon y authenticated todos los permisos sobre cada tabla nueva de public
-- (INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES y TRIGGER). Hasta ahora los frenaba solo RLS: si
-- una política quedara mal escrita, cualquiera podría escribir en solicitudes, pagos o garantías.
-- TRUNCATE, además, no pasa por RLS.
--
-- Desde ahora la API escribe directo solo donde la app lo necesita (js/datos.js), y solo en las
-- columnas que manda. Todo lo demás pasa por las funciones de la base (contratar, aceptar_solicitud,
-- enviar_postulacion, etc.), que son SECURITY DEFINER y no dependen de estos permisos. Tampoco
-- cambia nada para service_role (Edge Functions) ni para postgres (pg_cron y migraciones).
--
-- Lo que queda abierto, cada uno con su política de RLS:
--   usuarios               UPDATE de nombre, teléfono, foto y comuna (la persona, sus datos)
--   servicios              INSERT y UPDATE de los datos del servicio (prestador aprobado, sus categorías)
--   resenas                INSERT de solicitud, autor, puntaje y comentario (el cliente, una vez)
--   documentos             INSERT de prestador, tipo y archivo (el prestador, sus documentos)
--   prestador_ubicaciones  INSERT, UPDATE y DELETE del punto de partida (el prestador, el suyo)
--   config_viaje           UPDATE de los valores del estimado de bencina (solo un administrador)
-- anon no escribe directo en ninguna tabla.

-- 1. Quitar todo permiso de escritura en las tablas de public.
--    Al quitar INSERT o UPDATE de la tabla, Postgres quita también los permisos por columna,
--    así que el paso 2 los vuelve a dar uno por uno.
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated', t.relname);
  end loop;
end $$;

-- 2. Lo que la app escribe directo.
grant update (nombre, telefono, foto_url, comuna_habitual_id) on public.usuarios to authenticated;

grant insert (prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo, urgencia)
  on public.servicios to authenticated;
grant update (categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo, urgencia)
  on public.servicios to authenticated;

-- prestador_id lo completa validar_resena; visible y creado_en no los elige el cliente.
grant insert (solicitud_id, autor_id, puntaje, comentario) on public.resenas to authenticated;

-- El estado del documento (pendiente, aprobado) lo cambia solo Walvo.
grant insert (prestador_id, tipo, archivo_path) on public.documentos to authenticated;

-- La app guarda el punto con upsert (INSERT ... ON CONFLICT DO UPDATE), que también escribe prestador_id.
grant insert (prestador_id, latitud, longitud, referencia, rendimiento_km_l) on public.prestador_ubicaciones to authenticated;
grant update (prestador_id, latitud, longitud, referencia, rendimiento_km_l) on public.prestador_ubicaciones to authenticated;
grant delete on public.prestador_ubicaciones to authenticated;

grant update (rendimiento_km_l, factor_vial, precio_respaldo_clp, fuente_respaldo, horas_vigencia)
  on public.config_viaje to authenticated;

-- 3. Las tablas que se creen después en public parten sin permisos de escritura para la API.
--    Siguen recibiendo SELECT, y cada migración que necesite que la app escriba directo lo da
--    con un grant explícito, como arriba.
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

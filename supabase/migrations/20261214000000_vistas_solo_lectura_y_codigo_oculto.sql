-- Cierra dos agujeros encontrados en la revisión de seguridad del 14 de diciembre de 2026.
--
-- 1) Las vistas son de solo lectura.
--    Supabase da por defecto todos los permisos a anon y authenticated sobre lo que se crea en public,
--    también sobre las vistas. Como las vistas corren con los permisos de su dueño (saltan el RLS) y son
--    actualizables, cualquiera podía escribir a través de ellas: sin cuenta, cambiar o crear prestadores
--    "aprobados" con prestadores_publicos; con cuenta, cambiar el nombre de otras personas con contrapartes.
--    Aquí se dejan solo con SELECT, que es lo que la app usa.
revoke insert, update, delete, truncate, references, trigger on
  public.prestadores_publicos, public.resenas_publicas, public.contrapartes,
  public.mi_equipo, public.horas_ocupadas
  from anon, authenticated;

-- La búsqueda del catálogo es una vista materializada: ya no se puede escribir en ella, pero se le
-- quitan igual los permisos que sobran.
revoke insert, update, delete, truncate, references, trigger on public.catalogo_busqueda
  from anon, authenticated;

-- 2) El código de confirmación no se puede adivinar fuera de línea.
--    El prestador podía leer solicitudes.codigo_conf_hash y probar los 9.000 códigos de 4 dígitos en su
--    propio computador en segundos, sin pasar por el límite de 5 intentos de confirmar_codigo.
--    Ahora nadie con la API lee esa columna: se da permiso de lectura columna por columna a todas las
--    demás. Solo contratar y confirmar_codigo (security definer) la usan.
--    anon también recibe las columnas porque varias políticas (servicios, pagos, garantías, mensajes,
--    eventos, reportes, códigos) consultan solicitudes con los permisos de quien llama; el RLS de
--    solicitudes sigue sin mostrarle ninguna fila.
--    Si se agrega una columna a solicitudes, hay que darle permiso de lectura aquí mismo, o la app
--    no la podrá leer.
revoke select on public.solicitudes from anon, authenticated;
grant select (id, numero, cliente_id, servicio_id, prestador_id, tecnico_id, comuna_id, direccion,
              indicaciones, inicio_programado, estado, precio_clp, intentos_codigo, acepta_antes_de,
              ultimo_mensaje_en, creado_en, actualizado_en, cargo_cancelacion_clp)
  on public.solicitudes to anon, authenticated;

-- El límite de 5 intentos ya existe en confirmar_codigo (migración 20261213200000): cada código
-- equivocado suma 1 a solicitudes.intentos_codigo y, con 5 errores, la función rechaza cualquier
-- intento más, incluso el código correcto. Nadie puede bajar ese contador desde la API: solicitudes
-- no tiene políticas de escritura y solo las funciones del servidor la modifican.

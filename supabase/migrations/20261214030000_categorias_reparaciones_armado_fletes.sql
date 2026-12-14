-- Walvo: tres categorías nuevas de servicio.
--
-- 1. Reparaciones del hogar (reparaciones): gasfitería, electricidad, cerrajería, pintura y arreglos menores.
-- 2. Armado e instalación (armado): muebles, cortinas, repisas, TV en la pared, aire acondicionado.
-- 3. Fletes y mudanzas (fletes): traslados pequeños y mudanzas.
--
-- Cada una trae sus 5 motivos de reclamo de garantía. Son los mismos de js/reglas.js
-- (MOTIVOS_GARANTIA) y de la sección 11.4 y el Anexo C de docs/terminos-y-condiciones.md:
-- si cambias uno, cambia los otros (tests/reglas.test.js revisa que calcen).
--
-- Como en la migración 20261213190000, esto se carga solo en una base que ya tiene las
-- categorías, como producción. Una base nueva (por ejemplo, una rama de vista previa) recibe
-- las 8 categorías y todos los motivos desde supabase/seed.sql, en el mismo orden que la app.

-- 1. Categorías (quedan activas: aparecen en el buscador y en el formulario de postulación)
insert into categorias (nombre, slug, descripcion)
select v.nombre, v.slug, v.descripcion
  from (values
  (1, 'Reparaciones del hogar', 'reparaciones', 'Gasfitería, electricidad, cerrajería, pintura'),
  (2, 'Armado e instalación', 'armado', 'Muebles, cortinas, repisas, TV, aire acondicionado'),
  (3, 'Fletes y mudanzas', 'fletes', 'Traslados pequeños y mudanzas')
  ) as v (n, nombre, slug, descripcion)
 where exists (select 1 from categorias where slug = 'aseo')
   and not exists (select 1 from categorias c where c.slug = v.slug)
 order by v.n;

-- 2. Motivos del reclamo de garantía
insert into motivos_garantia (codigo, categoria_id, orden, texto)
select v.codigo, c.id, v.orden, v.texto
  from (values
  ('reparaciones_incompleto', 'reparaciones', 1, 'No se hizo todo lo que incluía el servicio'),
  ('reparaciones_falla', 'reparaciones', 2, 'Lo que repararon sigue fallando o volvió a fallar'),
  ('reparaciones_calidad', 'reparaciones', 3, 'El trabajo quedó mal hecho o mal terminado'),
  ('reparaciones_danos', 'reparaciones', 4, 'Se dañó, manchó o perdió algo de mi casa'),
  ('reparaciones_materiales', 'reparaciones', 5, 'Los materiales o repuestos son distintos o vienen con fallas'),
  ('armado_incompleto', 'armado', 1, 'No se armó o instaló todo lo contratado'),
  ('armado_firmeza', 'armado', 2, 'Quedó suelto, inestable o mal nivelado'),
  ('armado_funcionamiento', 'armado', 3, 'No funciona bien por cómo lo armaron o instalaron'),
  ('armado_danos', 'armado', 4, 'Se dañó, rayó o perdió algo de mi casa o de lo que armaron'),
  ('armado_ubicacion', 'armado', 5, 'No quedó en el lugar, la altura o la forma acordada'),
  ('fletes_incompleto', 'fletes', 1, 'No se trasladó todo lo contratado'),
  ('fletes_danos', 'fletes', 2, 'Algo llegó roto, rayado o dañado'),
  ('fletes_perdida', 'fletes', 3, 'Se perdió algo en el traslado'),
  ('fletes_inmueble', 'fletes', 4, 'Dañaron paredes, puertas, pisos o escaleras al cargar o descargar'),
  ('fletes_tiempo', 'fletes', 5, 'Llegaron con mucho retraso o no cumplieron el horario acordado')
  ) as v (codigo, slug, orden, texto)
  join categorias c on c.slug = v.slug
on conflict (codigo) do nothing;

-- Walvo: motivo obligatorio en el reclamo de garantía.
--
-- Al reclamar la garantía, el cliente elige el motivo de una lista cerrada: 5 motivos por cada
-- categoría de servicio, más el relato de qué pasó. El motivo tiene que ser de la categoría del
-- servicio reclamado. La lista es la misma de js/reglas.js (MOTIVOS_GARANTIA) y de la sección de
-- garantía de docs/terminos-y-condiciones.md: si cambias una, cambia las otras.
--
-- 1. Tabla motivos_garantia: la puede leer cualquiera; solo se cambia con una migración.
-- 2. reportes.motivo_garantia: el motivo elegido. Los reclamos anteriores quedan sin motivo.
-- 3. reclamar_garantia(p_id, p_motivo, p_texto) reemplaza a reclamar_garantia(p_id, p_texto).
--
-- Las categorías las carga supabase/seed.sql. En una base que todavía no las tiene (por ejemplo,
-- una rama de vista previa antes del seed), los motivos se cargan desde el seed.

-- 1. Motivos
create table motivos_garantia (
  codigo       text primary key check (codigo ~ '^[a-z_]{3,40}$'),
  categoria_id smallint not null references categorias (id),
  orden        smallint not null check (orden between 1 and 20),
  texto        text not null check (char_length(texto) between 3 and 120),   -- como se muestra en la app
  activo       boolean not null default true,
  unique (categoria_id, orden)
);

alter table motivos_garantia enable row level security;
create policy motivos_garantia_lectura on motivos_garantia for select using (true);
revoke insert, update, delete on motivos_garantia from anon, authenticated;
grant select on motivos_garantia to anon, authenticated;

insert into motivos_garantia (codigo, categoria_id, orden, texto)
select v.codigo, c.id, v.orden, v.texto
  from (values
  ('aseo_incompleto', 'aseo', 1, 'No se hizo todo lo que incluía el servicio'),
  ('aseo_calidad', 'aseo', 2, 'Quedó sucio o mal terminado'),
  ('aseo_danos', 'aseo', 3, 'Se dañó, manchó o perdió algo de mi casa'),
  ('aseo_productos', 'aseo', 4, 'Usaron productos o equipos inadecuados'),
  ('aseo_tiempo', 'aseo', 5, 'Trabajaron menos tiempo del contratado'),
  ('mascotas_incompleto', 'mascotas', 1, 'No se hizo todo lo que incluía el servicio'),
  ('mascotas_resultado', 'mascotas', 2, 'El baño, corte o arreglo quedó mal'),
  ('mascotas_salud', 'mascotas', 3, 'Mi mascota quedó con una herida, irritación o malestar'),
  ('mascotas_procedimiento', 'mascotas', 4, 'Hubo un error en la vacuna, el microchip u otro procedimiento'),
  ('mascotas_trato', 'mascotas', 5, 'Trataron mal a mi mascota o dañaron algo'),
  ('belleza_incompleto', 'belleza', 1, 'No se hizo todo lo que incluía el servicio o duró menos'),
  ('belleza_resultado', 'belleza', 2, 'El resultado no es el que acordamos o duró muy poco'),
  ('belleza_salud', 'belleza', 3, 'Tuve una herida, quemadura, alergia u otra reacción'),
  ('belleza_higiene', 'belleza', 4, 'Los materiales o equipos no estaban limpios'),
  ('belleza_productos', 'belleza', 5, 'Usaron productos distintos, vencidos o de mala calidad'),
  ('auto_incompleto', 'auto', 1, 'No se hizo todo lo que incluía el servicio'),
  ('auto_calidad', 'auto', 2, 'El lavado o el trabajo quedó mal hecho'),
  ('auto_danos', 'auto', 3, 'Mi vehículo quedó con rayas, golpes u otro daño'),
  ('auto_falla', 'auto', 4, 'Mi vehículo presenta una falla después del servicio'),
  ('auto_repuestos', 'auto', 5, 'Los repuestos o insumos son distintos o vienen con fallas'),
  ('eventos_incompleto', 'eventos', 1, 'No se entregó todo lo contratado'),
  ('eventos_calidad', 'eventos', 2, 'Los alimentos o materiales estaban en mal estado o eran de mala calidad'),
  ('eventos_contenido', 'eventos', 3, 'La clase o actividad no fue la acordada'),
  ('eventos_tiempo', 'eventos', 4, 'Duró menos de lo contratado o empezó muy tarde'),
  ('eventos_danos', 'eventos', 5, 'Se dañó, manchó o perdió algo del lugar o de mis cosas')
  ) as v (codigo, slug, orden, texto)
  join categorias c on c.slug = v.slug
on conflict (codigo) do nothing;

-- 2. El motivo queda en el reporte del reclamo
alter table reportes add column motivo_garantia text references motivos_garantia (codigo);
alter table reportes add constraint reportes_motivo_solo_garantia
  check (motivo_garantia is null or tipo = 'reclamo_garantia');

-- 3. Reclamar con motivo
drop function reclamar_garantia(uuid, text);

create function reclamar_garantia(p_id uuid, p_motivo text, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
  v_cat smallint;
begin
  if s.cliente_id is distinct from _exigir_sesion() then raise exception 'Solo el cliente puede reclamar'; end if;
  if s.estado <> 'garantia_vigente'
     or not exists (select 1 from garantias g where g.solicitud_id = p_id and g.estado = 'vigente' and g.vence_en > now()) then
    raise exception 'La garantía de este servicio no está vigente';
  end if;
  select categoria_id into v_cat from servicios where id = s.servicio_id;
  if not exists (select 1 from motivos_garantia m where m.codigo = p_motivo and m.categoria_id = v_cat and m.activo) then
    raise exception 'Elige el motivo del reclamo de la lista';
  end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Cuéntanos qué pasó'; end if;
  if length(trim(p_texto)) > 2000 then raise exception 'El relato puede tener hasta 2.000 caracteres'; end if;
  insert into reportes (solicitud_id, autor_id, tipo, motivo, motivo_garantia)
  values (p_id, s.cliente_id, 'reclamo_garantia', trim(p_texto), p_motivo);
  update garantias set estado = 'reclamada' where solicitud_id = p_id;
  perform _cambiar_estado(p_id, 'en_disputa', format('Reclamo de garantía del cliente: %s.',
    (select texto from motivos_garantia where codigo = p_motivo)));
end $$;

revoke execute on function reclamar_garantia(uuid, text, text) from public, anon;
grant execute on function reclamar_garantia(uuid, text, text) to authenticated;

-- Pruebas de las reseñas con fotos (migración 20261217013700): quién sube fotos al bucket "resenas",
-- qué fotos acepta la reseña y quién las ve.
-- Corren dentro de una transacción que se deshace al final. Se corren con tests/sql/correr.sh.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

-- Exige que la sentencia falle con un mensaje que contenga p_mensaje.
create function pruebas.debe_fallar(p_que text, p_sql text, p_mensaje text) returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA: % se ejecutó y debía fallar', p_que;
exception when others then
  if sqlerrm like 'FALLA:%' then raise; end if;
  if position(p_mensaje in sqlerrm) = 0 then
    raise exception 'FALLA: % falló con «%» y se esperaba «%»', p_que, sqlerrm, p_mensaje;
  end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.exigir(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.cuantas(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') x' into n;
  return n;
end $$;

-- Ruta válida de una foto nueva dentro de la carpeta de la solicitud.
create function pruebas.ruta(p_solicitud uuid) returns text language sql volatile as $$
  select p_solicitud::text || '/' || gen_random_uuid()::text || '.jpg'
$$;
grant execute on all functions in schema pruebas to anon, authenticated;

-- Quién es quién en el seed: dos servicios confirmados sin reseña. El seed trae uno solo, así que
-- se da por confirmado uno aceptado (dentro de esta transacción).
update solicitudes set estado = 'confirmado'
 where id = (select s.id from solicitudes s where s.estado = 'aceptado' order by s.creado_en, s.id limit 1);
create table pruebas.datos as
with libres as (
  select s.id, s.cliente_id, row_number() over (order by s.creado_en, s.id) as n
    from solicitudes s
   where s.estado in ('confirmado', 'garantia_vigente', 'cerrado')
     and not exists (select 1 from resenas r where r.solicitud_id = s.id))
select (select id from libres where n = 1) as solicitud,
       (select cliente_id from libres where n = 1) as cliente,
       (select id from libres where n = 2) as otra_solicitud,
       (select cliente_id from libres where n = 2) as otro_cliente_de_otra,
       (select u.id from usuarios u where not u.es_admin
           and u.id <> (select cliente_id from libres where n = 1) order by u.id limit 1) as otro_usuario,
       (select u.id from usuarios u where u.es_admin limit 1) as admin,
       (select s.id from solicitudes s where s.estado = 'pagado' order by s.creado_en limit 1) as sin_confirmar;
alter table pruebas.datos add column fotos text[];
grant select, update on pruebas.datos to anon, authenticated;
select pruebas.exigir('el seed trae los datos para las pruebas', (select solicitud is not null and otra_solicitud is not null
  and otro_usuario is not null and admin is not null from pruebas.datos));

select pruebas.exigir('el bucket es privado, solo JPEG y hasta 5 MB', exists (
  select 1 from storage.buckets where id = 'resenas' and not public
     and allowed_mime_types = array['image/jpeg'] and file_size_limit = 5242880));
select pruebas.exigir('resenas_publicas muestra las fotos', exists (
  select 1 from information_schema.columns where table_schema = 'public' and table_name = 'resenas_publicas' and column_name = 'fotos'));

------------------------------------------------------------------------------------------------
-- 1. Sin cuenta no se sube nada.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('anon sube una foto',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas', pruebas.ruta((select solicitud from pruebas.datos))),
  'row-level security');
reset role;

------------------------------------------------------------------------------------------------
-- 2. Otra persona no sube fotos al servicio de un cliente.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select otro_usuario from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.debe_fallar('otra persona sube una foto al servicio de un cliente',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas', pruebas.ruta((select solicitud from pruebas.datos))),
  'row-level security');
reset role;

------------------------------------------------------------------------------------------------
-- 3. El cliente del servicio confirmado sube sus fotos.
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select cliente from pruebas.datos), 'role', 'authenticated')::text, true);

select pruebas.debe_fallar('una foto que no es .jpg',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas',
         (select solicitud from pruebas.datos)::text || '/' || gen_random_uuid()::text || '.png'),
  'row-level security');
select pruebas.debe_fallar('una foto con otro nombre de archivo',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas', (select solicitud from pruebas.datos)::text || '/casa.jpg'),
  'row-level security');
select pruebas.debe_fallar('una foto en una subcarpeta',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas',
         (select solicitud from pruebas.datos)::text || '/x/' || gen_random_uuid()::text || '.jpg'),
  'row-level security');
select pruebas.debe_fallar('una foto de un servicio que todavía no se confirma',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas',
         pruebas.ruta(coalesce((select sin_confirmar from pruebas.datos), gen_random_uuid()))),
  'row-level security');

-- Sube 8 (el máximo por servicio): la novena ya no entra.
update pruebas.datos set fotos = array(select pruebas.ruta(solicitud) from generate_series(1, 8));
insert into storage.objects (bucket_id, name) select 'resenas', unnest(fotos) from pruebas.datos;
select pruebas.exigir('el cliente sube 8 fotos a su servicio', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L and name like %L', 'resenas', (select solicitud from pruebas.datos)::text || '/%')) = 8);
select pruebas.debe_fallar('la novena foto del mismo servicio',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas', pruebas.ruta((select solicitud from pruebas.datos))),
  'row-level security');
select pruebas.exigir('mientras no publica, el cliente ve lo que subió', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L and name like %L', 'resenas', (select solicitud from pruebas.datos)::text || '/%')) = 8);

-- La reseña solo acepta fotos ya subidas, de este servicio, sin repetir y hasta 4.
select pruebas.debe_fallar('una foto que no se subió',
  format('insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos) values (%L, auth.uid(), 5, %L, %L)',
         (select solicitud from pruebas.datos), 'Bien', array[pruebas.ruta((select solicitud from pruebas.datos))]),
  'no se terminó de subir');
select pruebas.debe_fallar('una foto de la carpeta de otro servicio',
  format('insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos) values (%L, auth.uid(), 5, %L, %L)',
         (select solicitud from pruebas.datos), 'Bien', array[pruebas.ruta((select otra_solicitud from pruebas.datos))]),
  'no corresponde a este servicio');
select pruebas.debe_fallar('una ruta de otro bucket o inventada',
  format('insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos) values (%L, auth.uid(), 5, %L, %L)',
         (select solicitud from pruebas.datos), 'Bien', array['../documentos/algo.jpg']),
  'no corresponde a este servicio');
select pruebas.debe_fallar('la misma foto dos veces',
  format('insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos) values (%L, auth.uid(), 5, %L, %L)',
         (select solicitud from pruebas.datos), 'Bien', array[(select fotos[1] from pruebas.datos), (select fotos[1] from pruebas.datos)]),
  'repetida');
select pruebas.debe_fallar('cinco fotos',
  format('insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos) values (%L, auth.uid(), 5, %L, %L)',
         (select solicitud from pruebas.datos), 'Bien', (select fotos[1:5] from pruebas.datos)),
  'hasta 4 fotos');

-- Publica con 2 fotos.
insert into resenas (solicitud_id, autor_id, puntaje, comentario, fotos)
select solicitud, auth.uid(), 5, 'Quedó impecable', fotos[1:2] from pruebas.datos;
select pruebas.exigir('el cliente publica su reseña con 2 fotos', exists (
  select 1 from resenas_publicas where solicitud_id = (select solicitud from pruebas.datos) and cardinality(fotos) = 2));

-- Ya publicada, no sube ni borra más fotos de ese servicio.
select pruebas.debe_fallar('subir otra foto después de publicar',
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'resenas', pruebas.ruta((select solicitud from pruebas.datos))),
  'row-level security');
delete from storage.objects where bucket_id = 'resenas';
select pruebas.exigir('después de publicar, el cliente ve solo las fotos de su reseña', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 2);
reset role;
select pruebas.exigir('después de publicar, el cliente no borra ninguna foto', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 8);

------------------------------------------------------------------------------------------------
-- 4. Antes de publicar, el cliente puede borrar lo que subió (otra solicitud).
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select otro_cliente_de_otra from pruebas.datos), 'role', 'authenticated')::text, true);
insert into storage.objects (bucket_id, name) values ('resenas', pruebas.ruta((select otra_solicitud from pruebas.datos)));
delete from storage.objects where bucket_id = 'resenas' and name like (select otra_solicitud from pruebas.datos)::text || '/%';
reset role;
select pruebas.exigir('el cliente borra una foto antes de publicar', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L and name like %L', 'resenas', (select otra_solicitud from pruebas.datos)::text || '/%')) = 0);

------------------------------------------------------------------------------------------------
-- 5. Quién ve las fotos.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.exigir('sin cuenta se ven solo las 2 fotos de la reseña publicada', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 2);
select pruebas.exigir('sin cuenta se ven las rutas de las fotos en resenas_publicas', exists (
  select 1 from resenas_publicas where solicitud_id = (select solicitud from pruebas.datos) and fotos = (select fotos[1:2] from pruebas.datos)));
delete from storage.objects where bucket_id = 'resenas';   -- sin política de borrado para anon: no borra nada
reset role;
select pruebas.exigir('sin cuenta no se borra ninguna foto', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 8);

-- El administrador oculta la reseña: sus fotos dejan de verse para el público, no para él.
update resenas set visible = false where solicitud_id = (select solicitud from pruebas.datos);
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.exigir('con la reseña oculta, sus fotos no se ven', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 0);
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', (select admin from pruebas.datos), 'role', 'authenticated')::text, true);
select pruebas.exigir('el administrador ve todas las fotos', pruebas.cuantas(
  format('select 1 from storage.objects where bucket_id = %L', 'resenas')) = 8);
reset role;

rollback;

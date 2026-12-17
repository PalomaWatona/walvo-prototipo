-- Reseñas con fotos: el cliente puede subir hasta 4 fotos del trabajo terminado junto con su reseña.
--
-- Las reseñas ya existían (puntaje de 1 a 5 y comentario, una por servicio, solo de un servicio
-- confirmado y solo de quien lo contrató). Aquí se les agregan las fotos:
--
--   1. resenas.fotos: rutas de las fotos dentro del bucket "resenas", hasta 4. El cliente las manda al
--      crear la reseña y validar_resena revisa que cada una esté en la carpeta de ese servicio y ya
--      se haya subido.
--   2. Bucket privado "resenas": solo fotos JPEG de hasta 5 MB. La app las achica y las vuelve a
--      guardar como JPEG antes de subirlas, lo que además les quita los datos ocultos de la cámara
--      (como la ubicación GPS de la casa).
--      Ruta de cada foto: <id de la solicitud>/<uuid>.jpg
--      - Sube fotos solo el cliente de un servicio confirmado (o en garantía o cerrado) que todavía no
--        tiene reseña, y hasta 8 archivos por servicio (4 fotos y margen para reintentar).
--      - Cualquiera, con o sin cuenta, ve las fotos de una reseña visible. Si el administrador oculta
--        la reseña, sus fotos dejan de verse. El administrador ve todas.
--      - Mientras la reseña no se publica, el cliente ve y puede borrar lo que subió (por si se
--        arrepiente o falla la publicación).
--   3. resenas_publicas suma la columna fotos (solo las rutas; la app pide enlaces firmados).

-- 1. Columna con las rutas de las fotos.
alter table public.resenas add column fotos text[] not null default '{}'
  constraint resenas_fotos_max check (cardinality(fotos) <= 4);

grant insert (fotos) on public.resenas to authenticated;

create or replace function public.validar_resena() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text;
begin
  select s.prestador_id into new.prestador_id
  from solicitudes s
  where s.id = new.solicitud_id and s.cliente_id = new.autor_id
    and s.estado in ('confirmado', 'garantia_vigente', 'cerrado');
  if not found then raise exception 'Solo se reseña un servicio pagado y confirmado'; end if;

  new.fotos := coalesce(new.fotos, '{}');
  if cardinality(new.fotos) > 4 then raise exception 'Puedes subir hasta 4 fotos por reseña'; end if;
  if cardinality(new.fotos) <> (select count(distinct x) from unnest(new.fotos) x) then
    raise exception 'Hay una foto repetida en la reseña';
  end if;
  foreach f in array new.fotos loop
    if f is null or f !~ ('^' || new.solicitud_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
      raise exception 'Una de las fotos no corresponde a este servicio';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'resenas' and o.name = f) then
      raise exception 'Una de las fotos no se terminó de subir. Inténtalo de nuevo';
    end if;
  end loop;
  return new;
end $$;

-- 2. Bucket de las fotos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resenas', 'resenas', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- Servicio del cliente que llama, ya confirmado y todavía sin reseña. p_carpeta es el id de la solicitud.
create function privado.resena_pendiente(p_carpeta text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from solicitudes s
                  where s.id::text = p_carpeta and s.cliente_id = auth.uid()
                    and s.estado in ('confirmado', 'garantia_vigente', 'cerrado')
                    and not exists (select 1 from resenas r where r.solicitud_id = s.id))
$$;

create function privado.puede_subir_foto_resena(p_carpeta text) returns boolean
language sql stable security definer set search_path = public as $$
  select privado.resena_pendiente(p_carpeta)
     and (select count(*) from storage.objects o
           where o.bucket_id = 'resenas' and (storage.foldername(o.name))[1] = p_carpeta) < 8
$$;

-- La foto es parte de una reseña visible.
create function privado.foto_de_resena_visible(p_ruta text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from resenas r where r.visible and p_ruta = any (r.fotos))
$$;

revoke execute on function privado.resena_pendiente(text), privado.puede_subir_foto_resena(text),
  privado.foto_de_resena_visible(text) from public;
grant execute on function privado.resena_pendiente(text), privado.puede_subir_foto_resena(text),
  privado.foto_de_resena_visible(text) to anon, authenticated, service_role;

create policy "resenas: subir fotos del servicio propio" on storage.objects for insert to authenticated
  with check (bucket_id = 'resenas'
              and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
              and privado.puede_subir_foto_resena((storage.foldername(name))[1]));
create policy "resenas: ver fotos publicadas" on storage.objects for select to anon, authenticated
  using (bucket_id = 'resenas'
         and (privado.foto_de_resena_visible(name)
              or privado.resena_pendiente((storage.foldername(name))[1])
              or (select privado.es_admin())));
create policy "resenas: borrar fotos antes de publicar" on storage.objects for delete to authenticated
  using (bucket_id = 'resenas' and privado.resena_pendiente((storage.foldername(name))[1]));

-- 3. La vista pública suma las fotos al final (las columnas anteriores no cambian).
create or replace view public.resenas_publicas with (security_barrier) as
select r.solicitud_id, r.prestador_id, r.puntaje, r.comentario, r.creado_en,
       split_part(u.nombre, ' ', 1)
         || coalesce(' ' || left(nullif(split_part(u.nombre, ' ', 2), ''), 1) || '.', '') as autor,
       r.fotos
  from resenas r join usuarios u on u.id = r.autor_id
 where r.visible;

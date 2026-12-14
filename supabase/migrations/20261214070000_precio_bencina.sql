-- Precio de la bencina para el estimado del viaje del prestador, actualizado una vez al día desde
-- Bencina en Línea, la plataforma oficial de la Comisión Nacional de Energía (CNE).
--
-- Cómo funciona:
--   1. config_viaje guarda los valores del estimado (rendimiento por defecto de 10 km por litro, factor de calle
--      y un precio de respaldo). Se cambian en la base, sin tocar código:
--        update config_viaje set rendimiento_km_l = 11;
--   2. Todos los días pg_cron corre actualizar_precio_bencina(): entra a la API de la CNE (api.cne.cl) con la cuenta
--      guardada en Supabase Vault, descarga las estaciones de servicio y guarda el promedio de la bencina 93 de cada
--      comuna y del país en precios_bencina. Cada intento queda en precios_bencina_actualizaciones.
--   3. precios_bencina_vigentes() da, para cada comuna de Walvo, el precio que usa la app: el de la comuna o, si ahí
--      no hay estaciones, el promedio del país. Si la última descarga tiene más de 26 horas lo marca desactualizado,
--      y si nunca hubo una descarga usa el precio de respaldo de config_viaje.
--
-- Lo que falta hacer a mano una vez (la CNE pide una cuenta gratuita para usar su API):
--   a. Crear la cuenta en api.cne.cl.
--   b. Guardar el correo y la clave en Vault (Supabase > Project Settings > Vault, o con SQL):
--        select vault.create_secret('correo@ejemplo.cl', 'cne_email');
--        select vault.create_secret('la-clave', 'cne_password');
--   c. Probar: select actualizar_precio_bencina();  y revisar  select * from precios_bencina_actualizaciones;
-- Mientras no estén las credenciales, cada intento queda registrado como fallido y la app usa el precio de respaldo.

------------------------------------------------------------------------------------------------
-- 1. Valores del estimado (una sola fila)
create table config_viaje (
  id                  boolean primary key default true check (id),
  rendimiento_km_l    numeric(4,1) not null default 10   check (rendimiento_km_l between 2 and 50),
  factor_vial         numeric(3,2) not null default 1.30 check (factor_vial between 1 and 3),
  precio_respaldo_clp integer      not null default 1510 check (precio_respaldo_clp between 300 and 5000),
  fuente_respaldo     text         not null default 'promedio de la bencina 93 en la Región Metropolitana informado a la CNE al 13 de diciembre de 2026'
                                   check (char_length(fuente_respaldo) between 1 and 200),
  horas_vigencia      smallint     not null default 26   check (horas_vigencia between 1 and 720),
  actualizado_en      timestamptz  not null default now()
);
comment on table config_viaje is 'Valores del estimado de combustible del viaje del prestador. Una sola fila; se cambia con update.';
comment on column config_viaje.rendimiento_km_l is 'Km por litro que se usa cuando el prestador no indica el de su vehículo.';
comment on column config_viaje.factor_vial is 'Cuánto más largo es el camino por calle que la línea recta.';
comment on column config_viaje.precio_respaldo_clp is 'Precio del litro que se usa si nunca se pudo descargar el de la CNE.';
comment on column config_viaje.horas_vigencia is 'Después de cuántas horas sin descarga nueva el precio se muestra como desactualizado.';
insert into config_viaje default values;

alter table config_viaje enable row level security;
create policy config_viaje_lectura on config_viaje for select using (true);
create policy config_viaje_admin on config_viaje for update to authenticated
  using ((select es_admin())) with check ((select es_admin()));
revoke all on config_viaje from anon, authenticated;
grant select on config_viaje to anon, authenticated;
grant update (rendimiento_km_l, factor_vial, precio_respaldo_clp, fuente_respaldo, horas_vigencia) on config_viaje to authenticated;

create function _tocar_config_viaje() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  return new;
end $$;
create trigger tocar_config_viaje before update on config_viaje for each row execute function _tocar_config_viaje();
revoke execute on function _tocar_config_viaje() from public, anon, authenticated;

------------------------------------------------------------------------------------------------
-- 2. Precios descargados y registro de cada intento
create table precios_bencina (
  fecha       date        not null,                                 -- día de la descarga, hora de Chile
  comuna      text        not null,                                 -- nombre de la comuna como lo da la CNE; '' es el promedio del país
  comuna_id   integer     references comunas (id) on delete set null,  -- si es una comuna de Walvo
  precio_clp  integer     not null check (precio_clp between 300 and 5000),  -- promedio del litro de bencina 93
  estaciones  integer     not null check (estaciones > 0),          -- cuántas estaciones entraron al promedio
  obtenido_en timestamptz not null default now(),
  primary key (fecha, comuna)
);
create index precios_bencina_comuna on precios_bencina (comuna_id, fecha desc) where comuna_id is not null;
comment on table precios_bencina is 'Promedio diario del litro de bencina 93 por comuna y del país, con datos de Bencina en Línea (CNE).';

-- Son precios públicos: cualquiera los puede leer. Solo los escribe actualizar_precio_bencina().
alter table precios_bencina enable row level security;
create policy precios_bencina_lectura on precios_bencina for select using (true);
revoke all on precios_bencina from anon, authenticated;
grant select on precios_bencina to anon, authenticated;

create table precios_bencina_actualizaciones (
  id           bigint generated always as identity primary key,
  intentado_en timestamptz not null default now(),
  ok           boolean     not null,
  detalle      text        not null,
  estaciones   integer,
  comunas      integer
);
alter table precios_bencina_actualizaciones enable row level security;
create policy actualizaciones_admin on precios_bencina_actualizaciones for select to authenticated
  using ((select es_admin()));
revoke all on precios_bencina_actualizaciones from anon, authenticated;
grant select on precios_bencina_actualizaciones to authenticated;

------------------------------------------------------------------------------------------------
-- 3. Leer la respuesta de la CNE y guardar los promedios del día
-- Para comparar nombres de comuna sin mayúsculas ni tildes ("Machalí" y "MACHALI" son la misma).
create function _comuna_normalizada(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(lower(translate(coalesce(p, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')))
$$;

-- p_estaciones es la respuesta de GET https://api.cne.cl/api/v4/estaciones: una lista de estaciones, cada una con
-- ubicacion.nombre_comuna y precios["93"].precio (texto, por ejemplo "1483.000"). Si la estación no informa la 93
-- atendida se usa la autoservicio (A93). Se descartan los precios fuera de 300 a 5.000 pesos.
create function _guardar_precios_bencina(p_estaciones jsonb, p_fecha date default null)
returns table (estaciones integer, comunas integer)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_lista jsonb := case jsonb_typeof(p_estaciones)
                     when 'array' then p_estaciones
                     when 'object' then coalesce(p_estaciones -> 'data', p_estaciones -> 'estaciones')
                   end;
  v_fecha date := coalesce(p_fecha, (now() at time zone 'America/Santiago')::date);
  v_estaciones integer;
  v_comunas integer;
begin
  if v_lista is null or jsonb_typeof(v_lista) <> 'array' then
    raise exception 'La respuesta de la CNE no trae una lista de estaciones';
  end if;

  drop table if exists pg_temp._precios_93;
  create temp table _precios_93 on commit drop as
  select coalesce(e -> 'ubicacion' ->> 'nombre_comuna', e ->> 'nombre_comuna', '') as comuna,
         p.precio
    from jsonb_array_elements(v_lista) as e
   cross join lateral (
     select t.v::numeric as precio
       from (values (1, e -> 'precios' -> '93' ->> 'precio'),
                    (2, e -> 'precios' -> 'A93' ->> 'precio')) as t (orden, v)
      where t.v ~ '^\s*[0-9]{3,4}(\.[0-9]+)?\s*$'
      order by t.orden
      limit 1) as p
   where jsonb_typeof(e) = 'object' and p.precio between 300 and 5000;

  select count(*) into v_estaciones from _precios_93;
  -- Una respuesta normal trae más de mil estaciones; muy pocas indica una respuesta incompleta o cambiada.
  if v_estaciones < 50 then
    raise exception 'La CNE devolvió solo % estaciones con precio de bencina 93', v_estaciones;
  end if;

  insert into precios_bencina (fecha, comuna, comuna_id, precio_clp, estaciones)
  select v_fecha, '', null, round(avg(precio)), count(*) from _precios_93
  on conflict (fecha, comuna) do update
    set precio_clp = excluded.precio_clp, estaciones = excluded.estaciones, obtenido_en = now();

  with por_comuna as (
    select max(comuna) as comuna, round(avg(precio)) as precio, count(*) as n
      from _precios_93
     where _comuna_normalizada(comuna) <> ''
     group by _comuna_normalizada(comuna))
  insert into precios_bencina (fecha, comuna, comuna_id, precio_clp, estaciones)
  select v_fecha, pc.comuna, c.id, pc.precio, pc.n
    from por_comuna pc
    left join comunas c on _comuna_normalizada(c.nombre) = _comuna_normalizada(pc.comuna)
  on conflict (fecha, comuna) do update
    set comuna_id = excluded.comuna_id, precio_clp = excluded.precio_clp, estaciones = excluded.estaciones,
        obtenido_en = now();
  get diagnostics v_comunas = row_count;

  -- Se guardan 120 días, suficiente para ver cómo cambió el precio sin que la tabla crezca sin fin.
  delete from precios_bencina where fecha < v_fecha - 120;
  return query select v_estaciones, v_comunas;
end $$;
revoke execute on function _guardar_precios_bencina(jsonb, date) from public, anon, authenticated;

------------------------------------------------------------------------------------------------
-- 4. Descargar de la CNE (usa la extensión http y las credenciales de Vault)
create function actualizar_precio_bencina() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_correo text;
  v_clave  text;
  v_resp   record;
  v_token  text;
  v_cuerpo jsonb;
  v_res    record;
  v_msg    text;
begin
  begin
    select max(decrypted_secret) filter (where name = 'cne_email'),
           max(decrypted_secret) filter (where name = 'cne_password')
      into v_correo, v_clave
      from vault.decrypted_secrets where name in ('cne_email', 'cne_password');
  exception when others then
    v_correo := null;
  end;
  if coalesce(v_correo, '') = '' or coalesce(v_clave, '') = '' then
    v_msg := 'Faltan las credenciales de la API de la CNE en Vault (cne_email y cne_password)';
    insert into precios_bencina_actualizaciones (ok, detalle) values (false, v_msg);
    return v_msg;
  end if;

  begin
    perform http_set_curlopt('CURLOPT_TIMEOUT', '90');

    select status, content into v_resp
      from http_post('https://api.cne.cl/api/login', jsonb_build_object('email', v_correo, 'password', v_clave));
    if v_resp.status not between 200 and 299 then
      raise exception 'La CNE no aceptó la cuenta al entrar (respuesta %)', v_resp.status;
    end if;
    v_cuerpo := v_resp.content::jsonb;
    v_token := coalesce(v_cuerpo ->> 'token', v_cuerpo ->> 'access_token', v_cuerpo -> 'data' ->> 'token');
    if coalesce(v_token, '') = '' then
      raise exception 'La CNE no devolvió un token al entrar';
    end if;

    select status, content into v_resp
      from http(('GET', 'https://api.cne.cl/api/v4/estaciones',
                 array[http_header('Authorization', 'Bearer ' || v_token), http_header('Accept', 'application/json')],
                 null, null)::http_request);
    if v_resp.status not between 200 and 299 then
      raise exception 'La CNE no entregó las estaciones (respuesta %)', v_resp.status;
    end if;

      select * into v_res from _guardar_precios_bencina(v_resp.content::jsonb);
    v_msg := format('Precios guardados: %s estaciones, %s comunas', v_res.estaciones, v_res.comunas);
    insert into precios_bencina_actualizaciones (ok, detalle, estaciones, comunas)
    values (true, v_msg, v_res.estaciones, v_res.comunas);
    return v_msg;
  exception when others then
    -- No se borra nada: la app sigue usando el último precio guardado y lo muestra como desactualizado.
    v_msg := left('No se pudo actualizar: ' || sqlerrm, 500);
    insert into precios_bencina_actualizaciones (ok, detalle) values (false, v_msg);
    return v_msg;
  end;
end $$;
revoke execute on function actualizar_precio_bencina() from public, anon, authenticated;

------------------------------------------------------------------------------------------------
-- 5. Precio que usa la app en cada comuna de Walvo
-- alcance: 'comuna' (promedio de sus estaciones), 'pais' (la comuna no tiene estaciones en la descarga)
-- o 'respaldo' (nunca hubo una descarga). desactualizado: la última descarga buena tiene más de horas_vigencia.
create function precios_bencina_vigentes()
returns table (comuna_id integer, precio_clp integer, fecha date, alcance text, estaciones integer,
               obtenido_en timestamptz, desactualizado boolean)
language sql stable security invoker set search_path = public as $$
  with cfg as (select * from config_viaje limit 1),
  ultima as (select max(fecha) as fecha, max(obtenido_en) as obtenido_en from precios_bencina),
  pais as (select p.* from precios_bencina p, ultima u where p.fecha = u.fecha and p.comuna = '')
  select c.id,
         coalesce(pc.precio_clp, pa.precio_clp, cfg.precio_respaldo_clp),
         coalesce(pc.fecha, pa.fecha),
         case when pc.precio_clp is not null then 'comuna' when pa.precio_clp is not null then 'pais' else 'respaldo' end,
         coalesce(pc.estaciones, pa.estaciones),
         coalesce(pc.obtenido_en, pa.obtenido_en),
         u.obtenido_en is null or u.obtenido_en < now() - make_interval(hours => cfg.horas_vigencia)
    from comunas c
   cross join cfg
   cross join ultima u
    left join pais pa on true
    left join precios_bencina pc on pc.comuna_id = c.id and pc.fecha = u.fecha
   order by c.id
$$;
grant execute on function precios_bencina_vigentes() to anon, authenticated;

------------------------------------------------------------------------------------------------
-- 6. Extensión http y tarea diaria. Si el proyecto no lo permite desde aquí, la migración sigue igual y se
--    activa a mano en Supabase > Database > Extensions (http) y con:
--    select cron.schedule('precio-bencina', '15 11 * * *', 'select public.actualizar_precio_bencina()');
--    (11:15 UTC: 8:15 en verano y 7:15 en invierno, hora de Chile)
do $$
declare
  f regprocedure;
begin
  if not exists (select 1 from pg_available_extensions where name = 'http') then
    raise notice 'La extensión http no está disponible: actualizar_precio_bencina() no podrá descargar precios';
  else
    begin
      create extension if not exists http with schema extensions;
      -- Solo la tarea diaria hace pedidos a internet desde la base: nadie de la app puede usar estas funciones.
      for f in select p.oid::regprocedure
                 from pg_proc p
                 join pg_depend d on d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
                 join pg_extension x on x.oid = d.refobjid and x.extname = 'http' loop
        execute format('revoke all on function %s from public, anon, authenticated', f);
      end loop;
    exception when others then
      raise notice 'No se pudo activar la extensión http desde la migración: %', sqlerrm;
    end;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('precio-bencina', '15 11 * * *', 'select public.actualizar_precio_bencina()');
    exception when others then
      raise notice 'No se pudo programar la descarga diaria del precio de la bencina: %', sqlerrm;
    end;
  else
    raise notice 'pg_cron no está activo: la descarga diaria del precio de la bencina se programa a mano';
  end if;
end $$;

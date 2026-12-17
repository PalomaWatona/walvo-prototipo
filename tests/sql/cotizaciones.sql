-- Pruebas de cotizar con fotos (migración 20261217050000): fotos en el bucket privado, quién ve cada cotización,
-- ofertas de los prestadores y contratar una oferta con su precio.
-- Corren dentro de una transacción que se deshace al final. Se corren con tests/sql/correr.sh.
-- Usan horarios de pasado mañana, así que se pueden correr a cualquier hora.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

create function pruebas.debe_fallar(p_que text, p_sql text, p_texto text default null, p_estado text default null)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA: % se ejecutó y debía fallar', p_que;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'FALLA:%' then raise; end if;
  if (p_estado is not null and sqlstate <> p_estado) or (p_texto is not null and position(p_texto in sqlerrm) = 0) then
    raise exception 'FALLA: % falló con % (%) y se esperaba % %', p_que, sqlstate, sqlerrm, coalesce(p_estado, ''), coalesce(p_texto, '');
  end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.exigir(p_que text, p_ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALLA: %', p_que; end if;
  raise notice 'ok: %', p_que;
end $$;

create function pruebas.como(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true)
$$;

create function pruebas.cuenta(p_correo text, p_saldo integer) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); v_rec uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at) values (v, p_correo, '{"nombre":"Cliente Prueba"}', now());
  insert into recargas (usuario_id, medio, monto_clp, estado, referencia) values (v, 'transferencia', p_saldo, 'aprobada', 'Prueba')
  returning id into v_rec;
  perform _mover_saldo(v, 'recarga', p_saldo, null, v_rec, 'Recarga de prueba');
  return v;
end $$;

create table pruebas.ids (clave text primary key, valor uuid);
grant select, insert on pruebas.ids to anon, authenticated;
create function pruebas.id(p text) returns uuid language sql stable as $$ select valor from pruebas.ids where clave = p $$;
create function pruebas.foto(p_cot text, p_archivo text) returns text language sql stable as $$
  select pruebas.id(p_cot) || '/' || p_archivo
$$;
create function pruebas.dia() returns date language sql stable as $$ select (now() at time zone 'America/Santiago')::date + 2 $$;
create table pruebas.num (clave text primary key, valor bigint);
grant select, insert on pruebas.num to anon, authenticated;
grant execute on all functions in schema pruebas to anon, authenticated;

-- VetMóvil (empresa de veterinaria) y uno de sus servicios; un independiente de otra categoría al que después se le
-- da un servicio de veterinaria para que compita.
insert into pruebas.ids values
  ('vet', '34834f0b-a5bd-4fe7-8f1f-6ff953027a91'),
  ('vetmovil', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  ('cot', gen_random_uuid()), ('cot2', gen_random_uuid()), ('cot_sin_fotos', gen_random_uuid());
insert into pruebas.ids select 'admin_vet', usuario_id from empresa_miembros
 where empresa_id = pruebas.id('vetmovil') and rol = 'administrador' limit 1;
insert into pruebas.ids select 'tecnico_vet', usuario_id from empresa_miembros
 where empresa_id = pruebas.id('vetmovil') and rol = 'tecnico' limit 1;
insert into pruebas.ids select 'otro', i.usuario_id from independientes i join prestadores p on p.id = i.prestador_id
 where p.estado_verificacion = 'aprobado'
   and not exists (select 1 from servicios s where s.prestador_id = p.id and s.categoria_id = (select categoria_id from servicios where id = pruebas.id('vet')))
 order by i.prestador_id limit 1;
insert into pruebas.ids select 'otro_id', prestador_id from independientes where usuario_id = pruebas.id('otro');
insert into pruebas.ids select 'admin', id from usuarios where es_admin limit 1;
insert into pruebas.ids values ('cliente', pruebas.cuenta('cotiza@prueba.test', 300000));
insert into pruebas.ids values ('vecino', pruebas.cuenta('vecino@prueba.test', 1000));
create table pruebas.datos as select
  (select categoria_id from servicios where id = pruebas.id('vet')) as categoria,
  (select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') order by comuna_id limit 1) as comuna,
  (select id from servicios where prestador_id = pruebas.id('vetmovil') and categoria_id <> (select categoria_id from servicios where id = pruebas.id('vet')) limit 1) as servicio_otra_cat;
grant select on pruebas.datos to anon, authenticated;
select pruebas.exigir('el seed trae VetMóvil, su administrador y técnico, otro prestador y un administrador',
  pruebas.id('admin_vet') is not null and pruebas.id('tecnico_vet') is not null and pruebas.id('otro') is not null
  and pruebas.id('admin') is not null and (select categoria is not null and comuna is not null from pruebas.datos));

-- Horario de pasado mañana, todo el día.
delete from servicio_horarios where servicio_id = pruebas.id('vet');
insert into servicio_horarios (servicio_id, fecha, desde, hasta) values (pruebas.id('vet'), pruebas.dia(), '00:00', '23:59');

------------------------------------------------------------------------------------------------
-- 1. Permisos
select pruebas.exigir('anon no ve cotizaciones, fotos ni ofertas',
  not has_table_privilege('anon', 'cotizaciones', 'select') and not has_table_privilege('anon', 'cotizacion_fotos', 'select')
  and not has_table_privilege('anon', 'cotizacion_ofertas', 'select'));
select pruebas.exigir('authenticated no escribe directo en las tablas de cotizaciones',
  not has_table_privilege('authenticated', 'cotizaciones', 'insert') and not has_table_privilege('authenticated', 'cotizaciones', 'update')
  and not has_table_privilege('authenticated', 'cotizacion_ofertas', 'insert') and not has_table_privilege('authenticated', 'cotizacion_ofertas', 'update')
  and not has_table_privilege('authenticated', 'cotizacion_fotos', 'insert'));
select pruebas.exigir('anon no puede pedir, ofertar ni listar',
  not has_function_privilege('anon', 'pedir_cotizacion(uuid, smallint, integer, text, date)', 'execute')
  and not has_function_privilege('anon', 'ofertar_cotizacion(uuid, uuid, integer, text)', 'execute')
  and not has_function_privilege('anon', 'cotizaciones_para_prestador()', 'execute'));
select pruebas.exigir('queda una sola contratar(), la que recibe la oferta',
  (select count(*) from pg_proc where proname = 'contratar' and pronamespace = 'public'::regnamespace) = 1
  and to_regprocedure('public.contratar(uuid, integer, text, date, time, text, text, numeric, numeric, uuid)') is not null);
select pruebas.exigir('el bucket de fotos es privado, de 5 MB y solo imágenes',
  exists (select 1 from storage.buckets where id = 'cotizaciones' and not public and file_size_limit = 5242880
          and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']));

------------------------------------------------------------------------------------------------
-- 2. El cliente sube fotos a la carpeta de su cotización nueva y la pide
set local role authenticated;
select pruebas.como(pruebas.id('cliente'));

insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot', '1.jpg'));
insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot', '2.jpg'));
select pruebas.exigir('el cliente sube fotos a la carpeta de su cotización',
  (select count(*) from storage.objects where bucket_id = 'cotizaciones') = 2);
select pruebas.exigir('la ruta de la foto no lleva el id del cliente',
  not exists (select 1 from storage.objects where bucket_id = 'cotizaciones' and position(pruebas.id('cliente')::text in name) > 0)
  and (select bool_and(owner_id = pruebas.id('cliente')::text) from storage.objects where bucket_id = 'cotizaciones'));
select pruebas.debe_fallar('no sube una foto a nombre de otro',
  format($q$insert into storage.objects (bucket_id, name, owner_id) values ('cotizaciones', %L, %L)$q$,
         pruebas.foto('cot', '3.jpg'), pruebas.id('vecino')), null, '42501');
select pruebas.como(pruebas.id('vecino'));
select pruebas.debe_fallar('otro cliente no sube a la carpeta de una cotización ajena',
  format($q$insert into storage.objects (bucket_id, name) values ('cotizaciones', %L)$q$, pruebas.foto('cot', '3.jpg')), null, '42501');
select pruebas.exigir('otro cliente no ve las fotos que todavía no se envían',
  not exists (select 1 from storage.objects where bucket_id = 'cotizaciones'));
select pruebas.como(pruebas.id('cliente'));
select pruebas.debe_fallar('no sube archivos que no son foto',
  format($q$insert into storage.objects (bucket_id, name) values ('cotizaciones', %L)$q$, pruebas.foto('cot', '3.pdf')), null, '42501');
-- Cada foto se sube en su propio pedido, como hace la app.
insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot', '3.jpg'));
insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot', '4.jpg'));
insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot', '5.jpg'));
select pruebas.debe_fallar('no sube una sexta foto',
  format($q$insert into storage.objects (bucket_id, name) values ('cotizaciones', %L)$q$, pruebas.foto('cot', '5.png')), null, '42501');

select pruebas.debe_fallar('sin fotos no se pide',
  $q$select pedir_cotizacion(pruebas.id('cot_sin_fotos'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Mi perro cojea de una pata')$q$,
  'Sube al menos una foto');
select pruebas.debe_fallar('la descripción no puede traer un teléfono',
  $q$select pedir_cotizacion(pruebas.id('cot'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Mi perro cojea, llámame al +56 9 8765 4321')$q$,
  'Quita los teléfonos');
select pruebas.debe_fallar('la descripción necesita al menos 10 caracteres',
  $q$select pedir_cotizacion(pruebas.id('cot'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), '  cojea  ')$q$,
  'al menos 10 caracteres');
select pruebas.debe_fallar('la fecha deseada no puede ser pasada',
  $q$select pedir_cotizacion(pruebas.id('cot'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Mi perro cojea de una pata', current_date - 3)$q$,
  'fecha deseada');
insert into pruebas.num select 'cot', pedir_cotizacion(pruebas.id('cot'), (select categoria from pruebas.datos), (select comuna from pruebas.datos),
  '  Mi perro cojea de la pata trasera desde ayer  ', pruebas.dia());
select pruebas.exigir('la cotización queda abierta por 7 días con sus 5 fotos',
  (select estado = 'abierta' and descripcion = 'Mi perro cojea de la pata trasera desde ayer' and vence_en > now() + interval '6 days'
     and (select count(*) from cotizacion_fotos f where f.cotizacion_id = c.id) = 5
     from cotizaciones c where c.id = pruebas.id('cot')));
select pruebas.debe_fallar('ya no se suben fotos a una cotización enviada',
  format($q$insert into storage.objects (bucket_id, name) values ('cotizaciones', %L)$q$, pruebas.foto('cot', '1.png')), null, '42501');
select pruebas.debe_fallar('la misma cotización no se envía dos veces',
  $q$select pedir_cotizacion(pruebas.id('cot'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Mi perro cojea de una pata')$q$,
  'ya se envió');

------------------------------------------------------------------------------------------------
-- 3. Quién ve la cotización
select pruebas.como(pruebas.id('vecino'));
select pruebas.exigir('otro cliente no ve la cotización ni sus fotos',
  not exists (select 1 from cotizaciones) and not exists (select 1 from cotizacion_fotos)
  and not exists (select 1 from storage.objects where bucket_id = 'cotizaciones'));

select pruebas.como(pruebas.id('otro'));
select pruebas.exigir('un prestador de otra categoría no la ve ni ve sus fotos',
  cotizaciones_para_prestador() = '[]'::jsonb and not exists (select 1 from storage.objects where bucket_id = 'cotizaciones'));

select pruebas.como(pruebas.id('tecnico_vet'));
select pruebas.exigir('un técnico no ve las cotizaciones de su empresa', cotizaciones_para_prestador() = '[]'::jsonb);

select pruebas.como(pruebas.id('admin_vet'));
select pruebas.exigir('VetMóvil ve la cotización con sus fotos, sin datos del cliente',
  (select count(*) = 1 and bool_and(x ->> 'id' = pruebas.id('cot')::text and jsonb_array_length(x -> 'fotos') = 5
          and not (x ? 'cliente_id') and x::text not like '%' || pruebas.id('cliente')::text || '%' and x -> 'mi_oferta' = 'null'::jsonb)
     from jsonb_array_elements(cotizaciones_para_prestador()) x));
select pruebas.exigir('VetMóvil ve las fotos de esa cotización en el bucket',
  (select count(*) from storage.objects where bucket_id = 'cotizaciones') = 5);
select pruebas.exigir('pero no lee la tabla de cotizaciones (ahí está el cliente)', not exists (select 1 from cotizaciones));

select pruebas.como(pruebas.id('admin'));
select pruebas.exigir('el administrador de Walvo ve la cotización', exists (select 1 from cotizaciones where id = pruebas.id('cot')));

------------------------------------------------------------------------------------------------
-- 4. Ofertas
select pruebas.como(pruebas.id('tecnico_vet'));
select pruebas.debe_fallar('un técnico no oferta',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 30000, null)$q$, 'Elige uno de tus servicios');

select pruebas.como(pruebas.id('admin_vet'));
select pruebas.debe_fallar('la nota no puede traer un correo',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 30000, 'Escríbeme a vet@ejemplo.cl')$q$, 'Quita los teléfonos');
select pruebas.debe_fallar('el precio tiene un mínimo',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 500, null)$q$, 'El precio tiene que estar');
select pruebas.debe_fallar('el servicio tiene que ser de la categoría de la cotización',
  $q$select ofertar_cotizacion(pruebas.id('cot'), (select servicio_otra_cat from pruebas.datos), 30000, null)$q$, 'categoría');
insert into pruebas.ids select 'oferta_vet', ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 30000, 'Incluye revisión y vendaje');
insert into pruebas.ids select 'oferta_vet_2', ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 28000, 'Incluye revisión y vendaje');
select pruebas.exigir('cambiar el precio actualiza la misma oferta',
  pruebas.id('oferta_vet') = pruebas.id('oferta_vet_2')
  and (select (x -> 'mi_oferta' ->> 'precio_clp')::int = 28000 from jsonb_array_elements(cotizaciones_para_prestador()) x));

-- El otro prestador publica un servicio de veterinaria en la comuna, sin horarios: no puede ofertar hasta tenerlos.
reset role;
with nuevo as (
  insert into servicios (prestador_id, categoria_id, nombre, precio_clp, unidad, duracion_min)
  values (pruebas.id('otro_id'), (select categoria from pruebas.datos), 'Curación a domicilio', 20000, 'servicio', 60) returning id)
insert into pruebas.ids select 'servicio_otro', id from nuevo;
insert into cobertura (comuna_id, prestador_id) values ((select comuna from pruebas.datos), pruebas.id('otro_id')) on conflict do nothing;
set local role authenticated;
select pruebas.como(pruebas.id('otro'));
select pruebas.exigir('con un servicio de la categoría en la comuna, el otro prestador ya la ve',
  jsonb_array_length(cotizaciones_para_prestador()) = 1);
select pruebas.debe_fallar('sin horarios publicados no oferta',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('servicio_otro'), 25000, null)$q$, 'no tiene horarios');
reset role;
insert into servicio_horarios (servicio_id, fecha, desde, hasta) values (pruebas.id('servicio_otro'), pruebas.dia(), '00:00', '23:59');
set local role authenticated;
select pruebas.como(pruebas.id('otro'));
insert into pruebas.ids select 'oferta_otro', ofertar_cotizacion(pruebas.id('cot'), pruebas.id('servicio_otro'), 25000, null);
select pruebas.exigir('el otro prestador no ve la oferta de VetMóvil',
  (select count(*) from cotizacion_ofertas) = 1);

select pruebas.como(pruebas.id('cliente'));
select pruebas.exigir('el cliente ve las 2 ofertas', (select count(*) from cotizacion_ofertas where cotizacion_id = pruebas.id('cot')) = 2);
select pruebas.como(pruebas.id('vecino'));
select pruebas.exigir('otro cliente no ve ofertas', not exists (select 1 from cotizacion_ofertas));
select pruebas.debe_fallar('otro cliente no puede cerrar la cotización',
  $q$select cerrar_cotizacion(pruebas.id('cot'))$q$, 'ya no está abierta');

------------------------------------------------------------------------------------------------
-- 5. Contratar una oferta
select pruebas.como(pruebas.id('vecino'));
select pruebas.debe_fallar('otro cliente no contrata la oferta',
  $q$select contratar(pruebas.id('vet'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '12:00', p_oferta => pruebas.id('oferta_vet'))$q$,
  'No encontramos esta oferta');
select pruebas.como(pruebas.id('cliente'));
select pruebas.debe_fallar('la oferta no sirve para otro servicio',
  $q$select contratar(pruebas.id('servicio_otro'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '12:00', p_oferta => pruebas.id('oferta_vet'))$q$,
  'no corresponde a este servicio');
select pruebas.debe_fallar('la oferta es para la comuna de la cotización',
  $q$select contratar(pruebas.id('vet'), (select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') and comuna_id <> (select comuna from pruebas.datos) limit 1),
     'Calle 1', pruebas.dia(), '12:00', p_oferta => pruebas.id('oferta_vet'))$q$, 'comuna de tu cotización');
insert into pruebas.ids select 'sol', contratar(pruebas.id('vet'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '12:00',
  p_oferta => pruebas.id('oferta_vet'));
reset role;
select pruebas.exigir('la solicitud cobra el precio ofrecido, no el del servicio',
  (select s.precio_clp = 28000 and s.oferta_id = pruebas.id('oferta_vet') from solicitudes s where s.id = pruebas.id('sol'))
  and (select p.monto_clp = 28000 and p.comision_clp = round(28000 * pr.comision_pct / 100) and p.retencion_clp = 4200
         from pagos p join prestadores pr on pr.id = pruebas.id('vetmovil') where p.solicitud_id = pruebas.id('sol')));
select pruebas.exigir('se descuenta del saldo el precio ofrecido más el cargo de servicio',
  _saldo(pruebas.id('cliente')) = 300000 - 28000 - coalesce((_config()).cargo_servicio_clp, 0));
set local role authenticated;
select pruebas.exigir('la oferta queda aceptada, la otra no elegida y la cotización contratada',
  (select estado from cotizacion_ofertas where id = pruebas.id('oferta_vet')) = 'aceptada'
  and (select estado from cotizacion_ofertas where id = pruebas.id('oferta_otro')) = 'no_elegida'
  and (select estado from cotizaciones where id = pruebas.id('cot')) = 'contratada');
select pruebas.debe_fallar('la misma oferta no se contrata dos veces',
  $q$select contratar(pruebas.id('vet'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '15:00', p_oferta => pruebas.id('oferta_vet'))$q$,
  'ya no está disponible');
select pruebas.como(pruebas.id('otro'));
select pruebas.debe_fallar('una cotización contratada ya no recibe ofertas',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('servicio_otro'), 22000, null)$q$, 'ya no recibe ofertas');

-- Contratar sin oferta sigue cobrando el precio del servicio.
select pruebas.como(pruebas.id('cliente'));
insert into pruebas.ids select 'sol_normal', contratar(pruebas.id('vet'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '16:00');
select pruebas.exigir('sin oferta, el precio es el del servicio',
  (select s.precio_clp = v.precio_clp and s.oferta_id is null from solicitudes s join servicios v on v.id = s.servicio_id where s.id = pruebas.id('sol_normal')));

------------------------------------------------------------------------------------------------
-- 6. Si VetMóvil rechaza, la cotización vuelve a quedar abierta con la otra oferta
select pruebas.como(pruebas.id('admin_vet'));
select rechazar_solicitud(pruebas.id('sol'));
reset role;
select pruebas.exigir('al rechazar, la cotización se reabre, la otra oferta vuelve y la rechazada queda no elegida',
  (select estado from cotizaciones where id = pruebas.id('cot')) = 'abierta'
  and (select estado from cotizacion_ofertas where id = pruebas.id('oferta_otro')) = 'enviada'
  and (select estado from cotizacion_ofertas where id = pruebas.id('oferta_vet')) = 'no_elegida');
set local role authenticated;
select pruebas.debe_fallar('VetMóvil no puede volver a cambiar una oferta no elegida',
  $q$select ofertar_cotizacion(pruebas.id('cot'), pruebas.id('vet'), 20000, null)$q$, 'ya no se puede cambiar');

select pruebas.como(pruebas.id('otro'));
select pruebas.debe_fallar('VetMóvil no puede retirar la oferta del otro', format($q$select retirar_oferta(%L)$q$, pruebas.id('oferta_vet')), 'ya no se puede retirar');
select retirar_oferta(pruebas.id('oferta_otro'));
insert into pruebas.ids select 'oferta_otro_2', ofertar_cotizacion(pruebas.id('cot'), pruebas.id('servicio_otro'), 24000, 'Llego en la tarde');
select pruebas.exigir('después de retirarla puede volver a ofertar',
  pruebas.id('oferta_otro_2') = pruebas.id('oferta_otro') and (select estado from cotizacion_ofertas where id = pruebas.id('oferta_otro')) = 'enviada');

------------------------------------------------------------------------------------------------
-- 7. Cerrar
select pruebas.como(pruebas.id('cliente'));
select cerrar_cotizacion(pruebas.id('cot'));
select pruebas.exigir('al cerrar, las ofertas quedan no elegidas',
  (select estado from cotizaciones where id = pruebas.id('cot')) = 'cerrada'
  and (select estado from cotizacion_ofertas where id = pruebas.id('oferta_otro')) = 'no_elegida');
select pruebas.debe_fallar('una oferta de una cotización cerrada no se contrata',
  $q$select contratar(pruebas.id('servicio_otro'), (select comuna from pruebas.datos), 'Calle 1', pruebas.dia(), '12:00', p_oferta => pruebas.id('oferta_otro'))$q$,
  'ya no está disponible');
select pruebas.como(pruebas.id('otro'));
select pruebas.exigir('el prestador sigue viendo la cotización que ofertó, como cerrada',
  (select x ->> 'estado' = 'cerrada' and x -> 'mi_oferta' ->> 'estado' = 'no_elegida' from jsonb_array_elements(cotizaciones_para_prestador()) x));

------------------------------------------------------------------------------------------------
-- 8. Límite de cotizaciones abiertas
select pruebas.como(pruebas.id('vecino'));
do $$
declare i int; v uuid;
begin
  for i in 1..5 loop
    v := gen_random_uuid();
    insert into storage.objects (bucket_id, name) values ('cotizaciones', v || '/1.jpg');
    perform pedir_cotizacion(v, (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Necesito una revisión ' || i);
  end loop;
end $$;
insert into storage.objects (bucket_id, name) values ('cotizaciones', pruebas.foto('cot2', '1.jpg'));
select pruebas.debe_fallar('no más de 5 cotizaciones abiertas a la vez',
  $q$select pedir_cotizacion(pruebas.id('cot2'), (select categoria from pruebas.datos), (select comuna from pruebas.datos), 'Una sexta revisión')$q$,
  'Ya tienes 5 cotizaciones abiertas');
select pruebas.debe_fallar('el cliente no ve quién de la empresa escribió la oferta',
  $q$select autor_id from cotizacion_ofertas$q$, null, '42501');

-- Hasta 60 fotos por persona en 24 horas: ya subió 6; con 54 más llega al tope.
do $$
declare i int;
begin
  for i in 1..54 loop
    insert into storage.objects (bucket_id, name) values ('cotizaciones', gen_random_uuid() || '/1.jpg');
  end loop;
end $$;
select pruebas.debe_fallar('no sube más de 60 fotos en un día',
  format($q$insert into storage.objects (bucket_id, name) values ('cotizaciones', %L)$q$, gen_random_uuid() || '/1.jpg'), null, '42501');

reset role;
rollback;
\echo 'Pruebas de cotizar con fotos: todas pasaron'

-- Pruebas de Veterinaria a domicilio, de los servicios de urgencia (migración 20261214040000) y del plazo
-- para aceptar que termina antes del servicio (migración 20261214050000).
-- Corren dentro de una transacción que se deshace al final, así que no dejan cambios.
-- Se corren con tests/sql/correr.sh (Postgres local con el seed cargado). Cualquier falla detiene el script.
\set ON_ERROR_STOP 1
begin;

create schema pruebas;
grant usage on schema pruebas to anon, authenticated;

create function pruebas.debe_fallar(p_que text, p_sql text, p_estado text default '42501', p_texto text default null)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA: % se ejecutó y debía fallar', p_que;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'FALLA:%' then raise; end if;
  if sqlstate <> p_estado or (p_texto is not null and sqlerrm not like '%' || p_texto || '%') then
    raise exception 'FALLA: % falló con % (%) y se esperaba % %', p_que, sqlstate, sqlerrm, p_estado, coalesce(p_texto, '');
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

-- Una cuenta de cliente con saldo.
create function pruebas.cuenta(p_correo text, p_saldo integer) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); v_rec uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at) values (v, p_correo, '{"nombre":"Cliente Prueba"}', now());
  insert into recargas (usuario_id, medio, monto_clp, estado, referencia) values (v, 'transferencia', p_saldo, 'aprobada', 'Prueba')
  returning id into v_rec;
  perform _mover_saldo(v, 'recarga', p_saldo, null, v_rec, 'Recarga de prueba');
  return v;
end $$;

-- Horas de inicio en hora de Chile, a tantos minutos desde ahora (redondeadas al minuto).
create function pruebas.en(p_min integer) returns timestamp language sql stable as $$
  select date_trunc('minute', (now() + make_interval(mins => p_min)) at time zone 'America/Santiago')
$$;

create table pruebas.ids (clave text primary key, valor uuid);
grant select, insert on pruebas.ids to anon, authenticated;
create function pruebas.id(p text) returns uuid language sql stable as $$ select valor from pruebas.ids where clave = p $$;
grant execute on all functions in schema pruebas to anon, authenticated;

insert into pruebas.ids values
  ('vet', '34834f0b-a5bd-4fe7-8f1f-6ff953027a91'),         -- consulta veterinaria de urgencia (VetMóvil)
  ('vetmovil', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  ('aseo', '3e073ce7-6874-47cf-8851-e2ac99989e83');         -- servicio de aseo, sin urgencia
insert into pruebas.ids select 'admin_vet', usuario_id from empresa_miembros
 where empresa_id = pruebas.id('vetmovil') and rol = 'administrador' limit 1;
insert into pruebas.ids values ('cliente', pruebas.cuenta('urgencia@prueba.test', 200000));

------------------------------------------------------------------------------------------------
-- 1. Categorías y datos
select pruebas.exigir('existe Veterinaria a domicilio con 5 motivos de garantía',
  (select count(*) from motivos_garantia m join categorias c on c.id = m.categoria_id where c.slug = 'veterinaria') = 5);
select pruebas.exigir('admiten urgencias veterinaria, reparaciones y auto, y ninguna otra',
  (select array_agg(slug order by slug) from categorias where permite_urgencia) = array['auto', 'reparaciones', 'veterinaria']);
select pruebas.exigir('la consulta veterinaria de ejemplo es de urgencia', (select urgencia from servicios where id = pruebas.id('vet')));
select pruebas.exigir('los demás servicios del seed no son de urgencia',
  (select count(*) from servicios where urgencia) = 1);

------------------------------------------------------------------------------------------------
-- 2. Quién marca la urgencia: el prestador, solo en una categoría que la admite
select pruebas.debe_fallar('marcar de urgencia un servicio de aseo (aunque sea el administrador de la base)',
  $q$update servicios set urgencia = true where id = pruebas.id('aseo')$q$, 'P0001', 'no admite');

set local role authenticated;
select pruebas.como(pruebas.id('admin_vet'));
update servicios set urgencia = false where id = pruebas.id('vet');
select pruebas.exigir('VetMóvil quita la urgencia de su consulta', not (select urgencia from servicios where id = pruebas.id('vet')));
update servicios set urgencia = true where id = pruebas.id('vet');
select pruebas.exigir('y la vuelve a marcar', (select urgencia from servicios where id = pruebas.id('vet')));
select pruebas.debe_fallar('VetMóvil marca de urgencia su peluquería de mascotas',
  $q$update servicios set urgencia = true where prestador_id = pruebas.id('vetmovil') and categoria_id = (select id from categorias where slug = 'mascotas')$q$,
  'P0001', 'no admite');
update servicios set urgencia = true where nombre = 'Lavado completo de auto sedán';
reset role;

select pruebas.exigir('VetMóvil no puede marcar de urgencia un servicio ajeno',
  not (select urgencia from servicios where nombre = 'Lavado completo de auto sedán'));

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.debe_fallar('anon cambia la urgencia', $q$update servicios set urgencia = false$q$);
reset role;

------------------------------------------------------------------------------------------------
-- 3. Contratar: anticipación y plazo para aceptar
-- Horario de prueba de 00:00 a 23:59 hoy, mañana y pasado mañana (hora de Chile), para no depender de la hora a la que corre la prueba.
delete from servicio_horarios where servicio_id in (pruebas.id('vet'), pruebas.id('aseo'));
insert into servicio_horarios (servicio_id, fecha, desde, hasta)
select s, (now() at time zone 'America/Santiago')::date + d, '00:00', '23:59'
  from unnest(array[pruebas.id('vet'), pruebas.id('aseo')]) s, generate_series(0, 2) d;

do $$
begin
  -- A menos de 61 minutos de la medianoche, el servicio de 60 minutos no cabe en el horario de prueba de 45 minutos más.
  if (pruebas.en(45))::time > time '22:58' or (pruebas.en(180))::time > time '22:58' or (pruebas.en(1620))::time > time '22:58' then
    raise exception 'FALLA: la prueba de urgencias no se puede correr cerca de la medianoche de Chile; corre de nuevo en una hora';
  end if;
end $$;

set local role authenticated;
select pruebas.como(pruebas.id('cliente'));
select pruebas.debe_fallar('una urgencia no se contrata con 20 minutos de anticipación',
  $q$select contratar(pruebas.id('vet'), (select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') limit 1),
     'Calle 1', pruebas.en(20)::date, pruebas.en(20)::time)$q$, 'P0001', 'futuras');
insert into pruebas.ids select 'pedido_urgente', contratar(pruebas.id('vet'),
  (select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') limit 1), 'Calle 1', pruebas.en(45)::date, pruebas.en(45)::time);
select pruebas.exigir('una urgencia para dentro de 45 minutos tiene 15 minutos para aceptar',
  (select acepta_antes_de = now() + interval '15 minutes' from solicitudes where id = pruebas.id('pedido_urgente')));
insert into pruebas.ids select 'pedido_urgente_tarde', contratar(pruebas.id('vet'),
  (select comuna_id from cobertura where prestador_id = pruebas.id('vetmovil') limit 1), 'Calle 1', pruebas.en(180)::date, pruebas.en(180)::time);
select pruebas.exigir('una urgencia para dentro de 3 horas tiene hasta 30 minutos antes del servicio',
  (select acepta_antes_de = (pruebas.en(180) at time zone 'America/Santiago') - interval '30 minutes'
     from solicitudes where id = pruebas.id('pedido_urgente_tarde')));
insert into pruebas.ids select 'pedido_normal_pronto', contratar(pruebas.id('aseo'), (select comuna_id from cobertura c join servicios s
  on s.prestador_id = c.prestador_id where s.id = pruebas.id('aseo') limit 1), 'Calle 1', pruebas.en(150)::date, pruebas.en(150)::time);
select pruebas.exigir('un servicio normal para dentro de 2 horas y media tiene hasta 30 minutos antes del servicio, no 24 horas',
  (select acepta_antes_de = (pruebas.en(150) at time zone 'America/Santiago') - interval '30 minutes'
     from solicitudes where id = pruebas.id('pedido_normal_pronto')));
insert into pruebas.ids select 'pedido_normal_lejos', contratar(pruebas.id('aseo'), (select comuna_id from cobertura c join servicios s
  on s.prestador_id = c.prestador_id where s.id = pruebas.id('aseo') limit 1), 'Calle 1', pruebas.en(1620)::date, pruebas.en(1620)::time);
select pruebas.exigir('un servicio normal para dentro de 27 horas tiene las 24 horas de siempre',
  (select acepta_antes_de = now() + interval '24 hours' from solicitudes where id = pruebas.id('pedido_normal_lejos')));
select pruebas.debe_fallar('un servicio normal no se contrata con 45 minutos de anticipación',
  $q$select contratar(pruebas.id('aseo'), (select comuna_id from cobertura c join servicios s on s.prestador_id = c.prestador_id
     where s.id = pruebas.id('aseo') limit 1), 'Calle 1', pruebas.en(45)::date, pruebas.en(45)::time)$q$, 'P0001', 'futuras');
reset role;

------------------------------------------------------------------------------------------------
-- 4. Vencimiento: pasan los 15 minutos sin respuesta y se devuelve todo al saldo
create temp table saldo_antes as select _saldo(pruebas.id('cliente')) as saldo,
  (select precio_clp + _cargo_servicio_de(id) from solicitudes where id = pruebas.id('pedido_urgente')) as pagado;
update solicitudes set creado_en = creado_en - interval '20 minutes', acepta_antes_de = acepta_antes_de - interval '20 minutes'
 where id = pruebas.id('pedido_urgente');

set local role authenticated;
select pruebas.como(pruebas.id('admin_vet'));
select pruebas.debe_fallar('VetMóvil acepta después del plazo',
  $q$select aceptar_solicitud(pruebas.id('pedido_urgente'), (select usuario_id from empresa_miembros
     where empresa_id = pruebas.id('vetmovil') and rol = 'tecnico' limit 1))$q$, 'P0001', 'plazo para aceptar');
reset role;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);   -- como la tarea programada, sin usuario
select pruebas.exigir('procesar_vencimientos devuelve la urgencia vencida y no las otras',
  (procesar_vencimientos() ->> 'vencidas')::int = 1);
select pruebas.exigir('la urgencia quedó vencida', (select estado = 'vencido' from solicitudes where id = pruebas.id('pedido_urgente')));
select pruebas.exigir('las otras siguen esperando respuesta', (select bool_and(estado = 'pagado') from solicitudes
  where id in (pruebas.id('pedido_urgente_tarde'), pruebas.id('pedido_normal_pronto'), pruebas.id('pedido_normal_lejos'))));
select pruebas.exigir('se devolvió el precio y el cargo al saldo',
  _saldo(pruebas.id('cliente')) = (select saldo + pagado from saldo_antes));
select pruebas.exigir('la nota dice 15 minutos',
  exists (select 1 from solicitud_eventos where solicitud_id = pruebas.id('pedido_urgente') and nota like 'Nadie aceptó en 15 minutos%'));

-- Un plazo que no es de 15 minutos ni de 24 horas se dice como corresponde.
update solicitudes set creado_en = now() - interval '91 minutes', acepta_antes_de = now() - interval '1 minute'
 where id = pruebas.id('pedido_normal_pronto');
select procesar_vencimientos();
select pruebas.exigir('la nota de un plazo de hora y media dice 1 hora y 30 minutos',
  exists (select 1 from solicitud_eventos where solicitud_id = pruebas.id('pedido_normal_pronto') and nota like 'Nadie aceptó en 1 hora y 30 minutos%'));

------------------------------------------------------------------------------------------------
-- 5. Postulación: se puede adjuntar el título
select pruebas.exigir('la regla de archivos acepta el título',
  (select with_check from pg_policies where policyname = 'postulaciones: adjuntar documentos') like '%titulo%');

\echo 'Pruebas de veterinaria y urgencias: todas pasaron'
rollback;

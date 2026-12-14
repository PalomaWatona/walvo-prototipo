-- Pruebas del cargo de servicio y del programa de referidos (migración 20261214020100).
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

-- Crea una cuenta como lo hace Supabase Auth al registrarse (con metadatos) y le carga saldo con una recarga aprobada.
create function pruebas.cuenta(p_correo text, p_nombre text, p_codigo text default null, p_saldo integer default 0)
returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); v_rec uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at)
  values (v, p_correo, jsonb_strip_nulls(jsonb_build_object('nombre', p_nombre, 'codigo_referido', p_codigo)), now());
  if p_saldo > 0 then
    insert into recargas (usuario_id, medio, monto_clp, estado, referencia) values (v, 'transferencia', p_saldo, 'aprobada', p_nombre)
    returning id into v_rec;
    perform _mover_saldo(v, 'recarga', p_saldo, null, v_rec, 'Recarga de prueba');
  end if;
  return v;
end $$;

create function pruebas.como(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true)
$$;

-- Un servicio de un prestador independiente con hora libre pasado mañana o después, por $10.000 o más.
create table pruebas.hueco as
select s.id as servicio, s.precio_clp as precio, h.fecha, h.desde as hora, c.comuna_id as comuna,
       i.usuario_id as prestador_usuario, s.prestador_id
  from servicios s
  join prestadores p on p.id = s.prestador_id and p.estado_verificacion = 'aprobado'
  join independientes i on i.prestador_id = s.prestador_id
  join servicio_horarios h on h.servicio_id = s.id and h.fecha >= current_date + 2
  join lateral (select comuna_id from cobertura where prestador_id = s.prestador_id limit 1) c on true
 where s.activo and s.precio_clp >= 10000
   and not exists (select 1 from horas_ocupadas o where o.servicio_id = s.id
                    and o.inicio < ((h.fecha + h.desde) at time zone 'America/Santiago') + interval '4 hours'
                    and o.fin > ((h.fecha + h.desde) at time zone 'America/Santiago'))
 order by h.fecha, s.precio_clp limit 1;
grant select on pruebas.hueco to anon, authenticated;
select pruebas.exigir('hay un servicio libre para probar', (select count(*) from pruebas.hueco) = 1);

create table pruebas.ids (clave text primary key, valor uuid);
grant select, insert on pruebas.ids to anon, authenticated;
create function pruebas.id(p text) returns uuid language sql stable as $$ select valor from pruebas.ids where clave = p $$;
grant execute on all functions in schema pruebas to anon, authenticated;

------------------------------------------------------------------------------------------------
-- 1. Configuración: la leen todos, nadie la cambia desde la API
select pruebas.exigir('cargo de servicio de $790', (select cargo_servicio_clp from configuracion) = 790);
select pruebas.exigir('bonos de $3.000 y $3.000',
  (select bono_referente_clp = 3000 and bono_referido_clp = 3000 from configuracion));
select pruebas.exigir('la comisión sigue en 12 %', (select bool_and(comision_pct = 12) from prestadores));

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pruebas.exigir('anon lee el cargo de servicio', (select cargo_servicio_clp from configuracion) = 790);
select pruebas.debe_fallar('anon cambia el cargo', $q$update configuracion set cargo_servicio_clp = 0$q$);
select pruebas.debe_fallar('anon usa un código de invitación', $q$select usar_codigo_referido('ABCDEF')$q$);
select pruebas.debe_fallar('anon pide sus referidos', $q$select mis_referidos()$q$);
reset role;

------------------------------------------------------------------------------------------------
-- 2. Quien invita: Camila (cliente del seed). Su código se crea la primera vez que lo pide.
insert into pruebas.ids values ('camila', 'd9392228-85d3-4435-8388-f519d68ce9e1');
set local role authenticated;
select pruebas.como(pruebas.id('camila'));
select pruebas.exigir('Camila tiene un código de 6 caracteres', (mis_referidos() ->> 'codigo') ~ '^[A-HJ-NP-Z2-9]{6}$');
select pruebas.exigir('pedirlo de nuevo da el mismo código',
  (mis_referidos() ->> 'codigo') = (select codigo from codigos_referido where usuario_id = auth.uid()));
select pruebas.debe_fallar('Camila cambia su código', $q$update codigos_referido set codigo = 'AAAAAA'$q$);
select pruebas.debe_fallar('Camila se anota invitados a mano',
  $q$insert into referidos (referido_id, referente_id, vence_en) values (auth.uid(), auth.uid(), now())$q$);
select pruebas.debe_fallar('Camila usa su propio código',
  $q$select usar_codigo_referido((select codigo from codigos_referido where usuario_id = auth.uid()))$q$, 'P0001', 'propio');
select pruebas.debe_fallar('Camila, que ya tiene pedidos, usa un código',
  $q$select usar_codigo_referido('ZZZZZZ')$q$, 'P0001', 'no existe');
select pruebas.debe_fallar('un cliente se entrega un bono', $q$select _premiar_referido(gen_random_uuid())$q$);
select pruebas.debe_fallar('un cliente se mueve saldo', $q$select _mover_saldo(auth.uid(), 'recarga', 1000)$q$);
reset role;

------------------------------------------------------------------------------------------------
create table pruebas.codigo_camila as select codigo from codigos_referido where usuario_id = pruebas.id('camila');
grant select on pruebas.codigo_camila to authenticated;

-- 3. Nueva persona que llega con el código de Camila al crear su cuenta, con $60.000 recargados.
insert into pruebas.ids values ('nico', pruebas.cuenta('nico@prueba.test', 'Nicolás Prueba',
  lower((select codigo from codigos_referido where usuario_id = pruebas.id('camila'))), 60000));
select pruebas.exigir('Nicolás quedó como invitado de Camila (el código vale en minúsculas)',
  (select referente_id = pruebas.id('camila') and estado = 'pendiente' from referidos where referido_id = pruebas.id('nico')));

-- Un código malo no impide crear la cuenta.
insert into pruebas.ids values ('sin', pruebas.cuenta('sin@prueba.test', 'Sin Código', 'NOEXISTE', 0));
select pruebas.exigir('con un código malo la cuenta se crea igual', exists (select 1 from usuarios where id = pruebas.id('sin')));
select pruebas.exigir('con un código malo no queda como invitado', not exists (select 1 from referidos where referido_id = pruebas.id('sin')));

set local role authenticated;
select pruebas.como(pruebas.id('nico'));
select pruebas.exigir('Nicolás ve quién lo invitó', (mis_referidos() -> 'invitado_por' ->> 'nombre') = 'Camila');
select pruebas.exigir('Nicolás ya no puede ingresar otro código', (mis_referidos() ->> 'puede_ingresar')::boolean = false);
select pruebas.debe_fallar('Nicolás usa un segundo código',
  $q$select usar_codigo_referido((select codigo from pruebas.codigo_camila))$q$, 'P0001', 'Ya ingresaste');

-- 4. Cargo de servicio al contratar
insert into pruebas.ids select 'pedido1', contratar(servicio, comuna, 'Calle de prueba 123', fecha, hora) from pruebas.hueco;
select pruebas.exigir('se descontó el precio más $790',
  mi_saldo() = 60000 - (select precio from pruebas.hueco) - 790);
select pruebas.exigir('el pago guarda el cargo de servicio',
  (select cargo_servicio_clp = 790 and monto_clp = (select precio from pruebas.hueco) from pagos where solicitud_id = pruebas.id('pedido1')));
select pruebas.exigir('un solo movimiento por precio y cargo',
  (select monto_clp from movimientos_saldo where solicitud_id = pruebas.id('pedido1') and tipo = 'pago_servicio')
    = -((select precio from pruebas.hueco) + 790));
select pruebas.exigir('después del primer pedido no se puede ingresar un código', (mis_referidos() ->> 'puede_ingresar')::boolean = false);

-- Cancelar antes de que acepten devuelve todo, también el cargo.
select cancelar_solicitud(pruebas.id('pedido1'));
select pruebas.exigir('cancelar devuelve el precio y el cargo', mi_saldo() = 60000);
reset role;

------------------------------------------------------------------------------------------------
-- 5. Rechazo del prestador: también devuelve el cargo.
set local role authenticated;
select pruebas.como(pruebas.id('nico'));
insert into pruebas.ids select 'pedido2', contratar(servicio, comuna, 'Calle de prueba 123', fecha, hora) from pruebas.hueco;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select rechazar_solicitud(pruebas.id('pedido2'));
select pruebas.como(pruebas.id('nico'));
select pruebas.exigir('el rechazo devuelve el precio y el cargo', mi_saldo() = 60000);
reset role;

------------------------------------------------------------------------------------------------
-- 6. Servicio completo: aceptar, llegar, código, garantía cumplida. Al cerrarse llegan los bonos.
set local role authenticated;
select pruebas.como(pruebas.id('nico'));
insert into pruebas.ids select 'pedido3', contratar(servicio, comuna, 'Calle de prueba 123', fecha, hora) from pruebas.hueco;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select aceptar_solicitud(pruebas.id('pedido3'));
select marcar_llegada(pruebas.id('pedido3'));
reset role;
-- El código lo da el cliente; aquí se lee directo de la tabla.
create temp table codigo_p3 as select codigo from codigos_confirmacion where solicitud_id = pruebas.id('pedido3');
grant select on codigo_p3 to authenticated;
set local role authenticated;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select pruebas.exigir('el prestador confirma con el código', confirmar_codigo(pruebas.id('pedido3'), (select codigo from codigo_p3)));
reset role;
select pruebas.exigir('la liquidación al prestador no incluye el cargo de servicio',
  (select monto_clp from liquidaciones where solicitud_id = pruebas.id('pedido3') and tipo = 'servicio')
    = (select precio - round(precio * 0.12) - round(precio * 0.15) from pruebas.hueco));
select pruebas.exigir('antes de cerrar no hay bono', (select estado from referidos where referido_id = pruebas.id('nico')) = 'pendiente');

update garantias set vence_en = now() - interval '1 minute' where solicitud_id = pruebas.id('pedido3');
create temp table saldo_camila_antes as select _saldo(pruebas.id('camila')) as saldo;
select set_config('request.jwt.claims', '{}', true);
select procesar_vencimientos();
select pruebas.exigir('el servicio quedó cerrado', (select estado from solicitudes where id = pruebas.id('pedido3')) = 'cerrado');
select pruebas.exigir('Camila recibió $3.000', _saldo(pruebas.id('camila')) = (select saldo from saldo_camila_antes) + 3000);
select pruebas.exigir('Nicolás recibió $3.000',
  _saldo(pruebas.id('nico')) = 60000 - (select precio from pruebas.hueco) - 790 + 3000);
select pruebas.exigir('la invitación quedó premiada',
  (select estado = 'premiado' and bono_referente_clp = 3000 and bono_referido_clp = 3000 and solicitud_id = pruebas.id('pedido3')
     from referidos where referido_id = pruebas.id('nico')));

set local role authenticated;
select pruebas.como(pruebas.id('camila'));
select pruebas.exigir('Camila ve a Nicolás como premiado',
  (select bool_or(x ->> 'nombre' = 'Nicolás' and x ->> 'estado' = 'premiado') from jsonb_array_elements(mis_referidos() -> 'invitados') x));
select pruebas.exigir('Camila ve su bono en los movimientos',
  exists (select 1 from movimientos_saldo where usuario_id = auth.uid() and tipo = 'bono_referido' and monto_clp = 3000));
select pruebas.exigir('Camila no ve el pedido de Nicolás', not exists (select 1 from solicitudes where id = pruebas.id('pedido3')));
reset role;

-- Cerrar de nuevo no paga dos veces.
select _premiar_referido(pruebas.id('pedido3'));
select pruebas.exigir('el bono se paga una sola vez',
  (select count(*) from movimientos_saldo where tipo in ('bono_referido', 'bono_bienvenida') and solicitud_id = pruebas.id('pedido3')) = 2);

------------------------------------------------------------------------------------------------
-- 7. Abusos
-- a) Invitarse entre dos: Ana invita a Beto; Beto no puede invitar a Ana.
insert into pruebas.ids values ('ana', pruebas.cuenta('ana@prueba.test', 'Ana Prueba'));
set local role authenticated;
select pruebas.como(pruebas.id('ana'));
create temp table codigo_ana as select mis_referidos() ->> 'codigo' as codigo;
reset role;
insert into pruebas.ids values ('beto', pruebas.cuenta('beto@prueba.test', 'Beto Prueba', (select codigo from codigo_ana)));
set local role authenticated;
select pruebas.como(pruebas.id('beto'));
create temp table codigo_beto as select mis_referidos() ->> 'codigo' as codigo;
grant select on codigo_beto to authenticated;
select pruebas.como(pruebas.id('ana'));
select pruebas.debe_fallar('Ana usa el código de Beto, a quien invitó',
  $q$select usar_codigo_referido((select codigo from codigo_beto))$q$, 'P0001', 'el uno al otro');
reset role;

-- b) Código ingresado tarde: cuenta creada hace 10 días.
insert into pruebas.ids values ('vieja', pruebas.cuenta('vieja@prueba.test', 'Cuenta Vieja'));
update usuarios set creado_en = now() - interval '10 days' where id = pruebas.id('vieja');
set local role authenticated;
select pruebas.como(pruebas.id('vieja'));
select pruebas.exigir('una cuenta de 10 días ya no puede ingresar código', (mis_referidos() ->> 'puede_ingresar')::boolean = false);
select pruebas.debe_fallar('una cuenta de 10 días usa un código',
  $q$select usar_codigo_referido((select codigo from codigo_beto))$q$, 'P0001', 'dentro de los 7 días');
reset role;

-- c) El servicio lo hace quien invitó: el prestador invita a un cliente y le hace el primer servicio. No hay bono.
create temp table codigo_prest as select _codigo_referido((select prestador_usuario from pruebas.hueco)) as codigo;
insert into pruebas.ids values ('amigo', pruebas.cuenta('amigo@prueba.test', 'Amigo Prestador', (select codigo from codigo_prest), 60000));
create temp table saldo_prest_antes as select _saldo((select prestador_usuario from pruebas.hueco)) as saldo;
set local role authenticated;
select pruebas.como(pruebas.id('amigo'));
insert into pruebas.ids select 'pedido4', contratar(servicio, comuna, 'Calle de prueba 456', fecha, hora) from pruebas.hueco;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select aceptar_solicitud(pruebas.id('pedido4'));
select marcar_llegada(pruebas.id('pedido4'));
reset role;
create temp table codigo_p4 as select codigo from codigos_confirmacion where solicitud_id = pruebas.id('pedido4');
grant select on codigo_p4 to authenticated;
set local role authenticated;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select confirmar_codigo(pruebas.id('pedido4'), (select codigo from codigo_p4));
reset role;
update garantias set vence_en = now() - interval '1 minute' where solicitud_id = pruebas.id('pedido4');
select set_config('request.jwt.claims', '{}', true);
select procesar_vencimientos();
select pruebas.exigir('si el servicio lo hizo quien invitó, la invitación se anula',
  (select estado from referidos where referido_id = pruebas.id('amigo')) = 'anulado');
select pruebas.exigir('y nadie recibe bono',
  _saldo((select prestador_usuario from pruebas.hueco)) = (select saldo from saldo_prest_antes)
  and not exists (select 1 from movimientos_saldo where usuario_id = pruebas.id('amigo') and tipo = 'bono_bienvenida'));

-- d) Pedido bajo el mínimo: la invitación sigue pendiente, sin bono.
update configuracion set referido_pedido_minimo_clp = 1000000;
insert into pruebas.ids values ('chico', pruebas.cuenta('chico@prueba.test', 'Pedido Chico', (select codigo from codigo_ana), 60000));
set local role authenticated;
select pruebas.como(pruebas.id('chico'));
insert into pruebas.ids select 'pedido5', contratar(servicio, comuna, 'Calle de prueba 789', fecha, hora) from pruebas.hueco;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select aceptar_solicitud(pruebas.id('pedido5'));
select marcar_llegada(pruebas.id('pedido5'));
reset role;
create temp table codigo_p5 as select codigo from codigos_confirmacion where solicitud_id = pruebas.id('pedido5');
grant select on codigo_p5 to authenticated;
set local role authenticated;
select pruebas.como((select prestador_usuario from pruebas.hueco));
select confirmar_codigo(pruebas.id('pedido5'), (select codigo from codigo_p5));
reset role;
update garantias set vence_en = now() - interval '1 minute' where solicitud_id = pruebas.id('pedido5');
select set_config('request.jwt.claims', '{}', true);
select procesar_vencimientos();
select pruebas.exigir('un pedido bajo el mínimo no da bono',
  (select estado from referidos where referido_id = pruebas.id('chico')) = 'pendiente'
  and not exists (select 1 from movimientos_saldo where usuario_id = pruebas.id('chico') and tipo = 'bono_bienvenida'));

-- e) Tope mensual: con tope 0, el invitado recibe su bono y quien invitó no.
update configuracion set referido_pedido_minimo_clp = 10000, referidos_max_mes = 0;
select _premiar_referido(pruebas.id('pedido5'));
select pruebas.exigir('con el tope alcanzado, el invitado recibe su bono',
  exists (select 1 from movimientos_saldo where usuario_id = pruebas.id('chico') and tipo = 'bono_bienvenida' and monto_clp = 3000));
select pruebas.exigir('y quien invitó no',
  not exists (select 1 from movimientos_saldo where usuario_id = pruebas.id('ana') and tipo = 'bono_referido'));

-- f) Con el cargo en 0, contratar descuenta solo el precio.
update configuracion set cargo_servicio_clp = 0;
set local role authenticated;
select pruebas.como(pruebas.id('nico'));
create temp table saldo_nico as select mi_saldo() as saldo;
insert into pruebas.ids select 'pedido6', contratar(servicio, comuna, 'Calle de prueba 123', fecha, hora) from pruebas.hueco;
select pruebas.exigir('con el cargo en 0 se descuenta solo el precio',
  mi_saldo() = (select saldo from saldo_nico) - (select precio from pruebas.hueco));
reset role;

\echo 'Pruebas del cargo de servicio y los referidos: todas pasaron'
rollback;

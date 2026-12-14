-- Pruebas de la postulación de prestador (migración 20261214090000): quien postula tiene que
-- detallar el servicio que va a prestar, además de marcar al menos una categoría y una comuna.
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
grant execute on all functions in schema pruebas to anon, authenticated;

create table pruebas.datos as
select (select min(id) from categorias)::smallint as categoria, (select min(id) from comunas)::int as comuna;
grant select on pruebas.datos to anon, authenticated;

select pruebas.exigir('la versión anterior de enviar_postulacion, sin detalle, ya no existe',
  to_regprocedure('public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[])') is null);
select pruebas.exigir('anon puede enviar una postulación',
  has_function_privilege('anon', 'public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[], text)', 'execute'));

-- El formulario es público: se prueba como anon.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select pruebas.debe_fallar('sin detalle del servicio no se puede postular (como lo llamaría una página vieja)',
  $q$select enviar_postulacion(p_tipo => 'independiente', p_nombre => 'Pedro Soto', p_rut => '11.111.111-1', p_contacto => 'Pedro Soto',
     p_correo => 'pedro@ejemplo.cl', p_telefono => null, p_descripcion => '10 años',
     p_categorias => array[(select categoria from pruebas.datos)], p_comunas => array[(select comuna from pruebas.datos)])$q$,
  'Detalla el servicio que vas a prestar');
select pruebas.debe_fallar('un detalle de solo espacios no cuenta',
  $q$select enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
     array[(select categoria from pruebas.datos)], array[(select comuna from pruebas.datos)], '        ')$q$,
  'Detalla el servicio que vas a prestar');
select pruebas.debe_fallar('un detalle de menos de 10 caracteres no alcanza',
  $q$select enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
     array[(select categoria from pruebas.datos)], array[(select comuna from pruebas.datos)], '  Gasfiter ')$q$,
  'al menos 10 caracteres');
select pruebas.debe_fallar('un detalle de más de 500 caracteres no entra',
  $q$select enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
     array[(select categoria from pruebas.datos)], array[(select comuna from pruebas.datos)], repeat('x', 501))$q$,
  'hasta 500 caracteres');
select pruebas.debe_fallar('sin categoría no se puede postular, aunque traiga el detalle',
  $q$select enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
     '{}', array[(select comuna from pruebas.datos)], 'Gasfitería: cambio de llaves y destapes')$q$,
  'Marca al menos una categoría');
select pruebas.debe_fallar('una categoría que no existe no cuenta como categoría',
  $q$select enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
     array[32000::smallint], array[(select comuna from pruebas.datos)], 'Gasfitería: cambio de llaves y destapes')$q$,
  'Marca al menos una categoría');

select pruebas.exigir('con categoría y detalle la postulación entra',
  enviar_postulacion('independiente', 'Pedro Soto', '11.111.111-1', 'Pedro Soto', 'pedro@ejemplo.cl', null, '10 años',
    array[(select categoria from pruebas.datos)], array[(select comuna from pruebas.datos)],
    '  Gasfitería: cambio de llaves, destape de cañerías y reparación de calefont  ') is not null);

reset role;
select pruebas.exigir('se guarda el detalle sin los espacios de los bordes, junto con la categoría',
  (select servicio_detalle = 'Gasfitería: cambio de llaves, destape de cañerías y reparación de calefont'
          and categorias = array[(select categoria from pruebas.datos)] and estado = 'pendiente'
     from postulaciones where correo = 'pedro@ejemplo.cl'));
select pruebas.exigir('la base no acepta un detalle de más de 500 caracteres ni escrito directo',
  (select count(*) = 1 from pg_constraint where conrelid = 'postulaciones'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%servicio_detalle%500%'));

\echo 'Pruebas de la postulación de prestador: todas pasaron'
rollback;

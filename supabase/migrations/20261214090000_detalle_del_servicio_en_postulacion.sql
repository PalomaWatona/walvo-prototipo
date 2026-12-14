-- Quien postula como prestador tiene que detallar el servicio que va a prestar.
--
-- Hasta ahora el formulario pedía las categorías y un texto de experiencia. La base ya exigía al
-- menos una categoría, pero no un detalle de qué hace la persona dentro de ella («Hogar» puede ser
-- gasfitería, electricidad o pintura). Desde esta migración:
--   1. postulaciones guarda ese detalle en servicio_detalle (entre 10 y 500 caracteres).
--   2. enviar_postulacion lo recibe en p_servicio_detalle y rechaza la postulación si falta o es muy corto.
--      Las postulaciones anteriores quedan sin detalle (la columna admite null para ellas).
--   3. El administrador lo ve en Verificaciones y en el correo de aviso.

alter table postulaciones
  add column servicio_detalle text check (char_length(servicio_detalle) <= 500);

-- La función cambia de firma (un parámetro más), así que se reemplaza. El parámetro nuevo tiene valor
-- por defecto para que una página vieja guardada en el navegador reciba el mensaje claro de abajo y no
-- un error de función inexistente.
drop function public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[]);

create function public.enviar_postulacion(p_tipo tipo_prestador, p_nombre text, p_rut text, p_contacto text,
                                          p_correo text, p_telefono text, p_descripcion text,
                                          p_categorias smallint[], p_comunas integer[],
                                          p_servicio_detalle text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id      uuid;
  v_correo  text := lower(trim(coalesce(p_correo, '')));
  v_rut     text := upper(trim(coalesce(p_rut, '')));
  v_detalle text := trim(coalesce(p_servicio_detalle, ''));
  v_cats    smallint[];
  v_coms    integer[];
begin
  if char_length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Falta el nombre o razón social'; end if;
  if char_length(trim(coalesce(p_contacto, ''))) < 2 then raise exception 'Falta tu nombre y apellido'; end if;
  if v_correo !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa tu correo: no parece válido'; end if;
  if v_rut !~ '^[0-9.]{7,10}-[0-9K]$' then raise exception 'El RUT debe tener el formato 12.345.678-9'; end if;
  if char_length(v_detalle) < 10 then
    raise exception 'Detalla el servicio que vas a prestar (al menos 10 caracteres)';
  end if;
  if char_length(v_detalle) > 500 then raise exception 'El detalle del servicio puede tener hasta 500 caracteres'; end if;
  if char_length(coalesce(p_descripcion, '')) > 2000 then raise exception 'La descripción puede tener hasta 2.000 caracteres'; end if;
  if char_length(coalesce(p_telefono, '')) > 30 then raise exception 'Revisa tu teléfono'; end if;

  select coalesce(array_agg(distinct c), '{}') into v_cats from unnest(coalesce(p_categorias, '{}')) c where c in (select id from categorias);
  select coalesce(array_agg(distinct c), '{}') into v_coms from unnest(coalesce(p_comunas, '{}')) c where c in (select id from comunas);
  if cardinality(v_cats) = 0 then raise exception 'Marca al menos una categoría de servicios'; end if;
  if cardinality(v_coms) = 0 then raise exception 'Marca al menos una comuna donde atiendes'; end if;

  if exists (select 1 from prestadores where rut = v_rut) then
    raise exception 'Ya hay un prestador registrado con ese RUT. Si es tuyo, entra por el acceso de prestadores';
  end if;
  if exists (select 1 from postulaciones where estado = 'pendiente' and (lower(correo) = v_correo or rut = v_rut)) then
    raise exception 'Ya tenemos una postulación tuya en revisión. Te avisaremos cuando la revisemos';
  end if;
  -- Freno contra envíos masivos: el formulario es público.
  if (select count(*) from postulaciones where creado_en > now() - interval '1 hour') >= 30 then
    raise exception 'Recibimos muchas postulaciones en la última hora. Intenta de nuevo más tarde';
  end if;

  insert into postulaciones (tipo, nombre, rut, contacto, correo, telefono, descripcion, servicio_detalle, categorias, comunas)
  values (p_tipo, trim(p_nombre), v_rut, trim(p_contacto), v_correo, nullif(trim(p_telefono), ''),
          nullif(trim(p_descripcion), ''), v_detalle, v_cats, v_coms)
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Ya tenemos una postulación tuya en revisión. Te avisaremos cuando la revisemos';
end $$;

revoke execute on function public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[], text) from public;
grant execute on function public.enviar_postulacion(tipo_prestador, text, text, text, text, text, text, smallint[], integer[], text)
  to anon, authenticated, service_role;

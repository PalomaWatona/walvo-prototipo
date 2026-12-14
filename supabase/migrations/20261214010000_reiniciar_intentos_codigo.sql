-- Un administrador puede reiniciar los intentos del código de confirmación de un servicio en curso.
--
-- confirmar_codigo (migración 20261213200000) rechaza todo después de 5 códigos equivocados, incluso el
-- correcto. Hasta ahora nadie podía destrabar ese servicio. Con esta función, un administrador vuelve el
-- contador a 0 y el prestador tiene de nuevo 5 intentos con el mismo código, que el cliente sigue viendo
-- en su pedido. No se genera un código nuevo. El cambio queda en el historial del servicio, con quién lo hizo.
create function reiniciar_intentos_codigo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s solicitudes := _solicitud(p_id);
begin
  perform _exigir_sesion();
  if not privado.es_admin() then raise exception 'Solo un administrador de Walvo reinicia los intentos del código'; end if;
  if s.estado <> 'en_curso' then raise exception 'El servicio no está en curso'; end if;
  if s.intentos_codigo = 0 then raise exception 'Este servicio no tiene intentos fallidos'; end if;
  update solicitudes set intentos_codigo = 0 where id = p_id;
  insert into solicitud_eventos (solicitud_id, de_estado, a_estado, actor_id, nota)
  values (p_id, s.estado, s.estado, auth.uid(),
          format('Un administrador de Walvo reinició los intentos del código de confirmación (había %s fallidos).', s.intentos_codigo));
end $$;

revoke execute on function reiniciar_intentos_codigo(uuid) from public, anon;
grant execute on function reiniciar_intentos_codigo(uuid) to authenticated, service_role;

-- Walvo: reglas de acceso por fila (RLS), vistas públicas y almacenamiento de documentos.
--
-- Principio: el navegador solo LEE con la clave pública (anon). Todo cambio de estado, pago,
-- mensaje o postulación pasa por las funciones de 20261213120200_procesos.sql, que validan
-- quién lo pide y en qué estado está la solicitud. Las únicas escrituras directas permitidas
-- son la reseña (la valida un trigger), los datos propios del usuario y sus documentos.

-- 1. Quién es quién
create function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select u.es_admin from usuarios u where u.id = (select auth.uid())), false)
$$;

-- Prestadores que administra el usuario: su perfil independiente o las empresas donde es administrador.
create function mis_prestadores() returns setof uuid
language sql stable security definer set search_path = public as $$
  select i.prestador_id from independientes i where i.usuario_id = (select auth.uid())
  union all
  select m.empresa_id from empresa_miembros m
   where m.usuario_id = (select auth.uid()) and m.activo and m.rol = 'administrador'
$$;

-- 2. Activar RLS en todas las tablas: sin política, nadie lee ni escribe desde la API.
alter table comunas              enable row level security;
alter table categorias           enable row level security;
alter table usuarios             enable row level security;
alter table prestadores          enable row level security;
alter table independientes       enable row level security;
alter table empresas             enable row level security;
alter table empresa_miembros     enable row level security;
alter table documentos           enable row level security;
alter table prestador_categorias enable row level security;
alter table cobertura            enable row level security;
alter table servicios            enable row level security;
alter table solicitudes          enable row level security;
alter table codigos_confirmacion enable row level security;
alter table mensajes             enable row level security;
alter table solicitud_eventos    enable row level security;
alter table pagos                enable row level security;
alter table garantias            enable row level security;
alter table liquidaciones        enable row level security;
alter table resenas              enable row level security;
alter table reportes             enable row level security;

-- 3. Catálogo público (también sin iniciar sesión)
create policy comunas_lectura    on comunas    for select using (true);
create policy categorias_lectura on categorias for select using (true);
create policy cobertura_lectura  on cobertura  for select using (true);
create policy prest_cat_lectura  on prestador_categorias for select using (true);

create policy prestadores_lectura on prestadores for select
  using (estado_verificacion = 'aprobado' or id in (select mis_prestadores()) or (select es_admin()));
create policy independientes_lectura on independientes for select
  using (exists (select 1 from prestadores p where p.id = prestador_id));   -- hereda la regla de prestadores
create policy empresas_lectura on empresas for select
  using (exists (select 1 from prestadores p where p.id = prestador_id));

create policy servicios_lectura on servicios for select
  using ((activo and exists (select 1 from prestadores p
                              where p.id = prestador_id and p.estado_verificacion = 'aprobado'))
         or prestador_id in (select mis_prestadores())
         or (select es_admin())
         or exists (select 1 from solicitudes s where s.servicio_id = servicios.id));  -- lo que ya contrató
create policy servicios_alta on servicios for insert to authenticated
  with check (prestador_id in (select mis_prestadores()));
create policy servicios_edicion on servicios for update to authenticated
  using (prestador_id in (select mis_prestadores()))
  with check (prestador_id in (select mis_prestadores()));

create policy resenas_lectura on resenas for select using (visible or (select es_admin()));
create policy resenas_alta on resenas for insert to authenticated
  with check (autor_id = (select auth.uid()));   -- el trigger valida que el servicio sea suyo y esté confirmado

-- 4. Usuarios: cada uno ve y edita lo suyo; el administrador ve a todos.
create policy usuarios_lectura on usuarios for select
  using (id = (select auth.uid()) or (select es_admin()));
create policy usuarios_edicion on usuarios for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on usuarios from anon, authenticated;
grant update (nombre, telefono, foto_url, comuna_habitual_id) on usuarios to authenticated;  -- es_admin no

create policy miembros_lectura on empresa_miembros for select
  using (usuario_id = (select auth.uid()) or empresa_id in (select mis_prestadores()) or (select es_admin()));

-- 5. Solicitudes y lo que cuelga de ellas: cliente, prestador, técnico asignado o administrador.
create policy sol_cliente   on solicitudes for select using (cliente_id = (select auth.uid()));
create policy sol_prestador on solicitudes for select using (prestador_id in (select mis_prestadores()));
create policy sol_tecnico   on solicitudes for select using (tecnico_id = (select auth.uid()));
create policy sol_admin     on solicitudes for select using ((select es_admin()));

-- El código de confirmación solo lo ve el cliente: el prestador lo recibe de su mano al terminar.
create policy codigos_cliente on codigos_confirmacion for select
  using (exists (select 1 from solicitudes s
                  where s.id = solicitud_id and s.cliente_id = (select auth.uid())));

-- Las subconsultas sobre solicitudes aplican sus propias políticas: se ve lo de las solicitudes que se ven.
create policy mensajes_lectura on mensajes for select
  using (exists (select 1 from solicitudes s where s.id = solicitud_id));
create policy eventos_lectura on solicitud_eventos for select
  using (exists (select 1 from solicitudes s where s.id = solicitud_id));
create policy pagos_lectura on pagos for select
  using (exists (select 1 from solicitudes s where s.id = solicitud_id));
create policy garantias_lectura on garantias for select
  using (exists (select 1 from solicitudes s where s.id = solicitud_id));
create policy reportes_lectura on reportes for select
  using (autor_id = (select auth.uid()) or exists (select 1 from solicitudes s where s.id = solicitud_id));
create policy liquidaciones_lectura on liquidaciones for select
  using (prestador_id in (select mis_prestadores()) or (select es_admin()));

-- 6. Documentos de verificación: el prestador sube los suyos mientras está pendiente; el administrador los revisa.
create policy documentos_lectura on documentos for select
  using (prestador_id in (select mis_prestadores()) or (select es_admin()));
create policy documentos_alta on documentos for insert to authenticated
  with check (prestador_id in (select mis_prestadores())
              and exists (select 1 from prestadores p
                           where p.id = prestador_id and p.estado_verificacion = 'pendiente'));

insert into storage.buckets (id, name, public)
values ('documentos', 'documentos', false)
on conflict (id) do nothing;

-- Ruta de cada archivo: <id del prestador>/<tipo>-<marca de tiempo>.<extensión>
create policy "documentos: subir los propios" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos'
              and (storage.foldername(name))[1] in (select m::text from mis_prestadores() m));
create policy "documentos: ver los propios o administrador" on storage.objects for select to authenticated
  using (bucket_id = 'documentos'
         and ((storage.foldername(name))[1] in (select m::text from mis_prestadores() m) or (select es_admin())));

-- 7. Vistas de solo lectura para la app. Corren con los permisos de su dueño, así que cada una
--    filtra explícitamente y expone solo columnas seguras.

-- Ficha pública del prestador, con su cobertura y el tamaño de su equipo.
create view prestadores_publicos with (security_barrier) as
select p.id, p.tipo, p.rut, p.nombre_visible, p.descripcion,
       p.calificacion_prom, p.n_resenas, p.estado_verificacion, p.creado_en,
       extract(year from p.creado_en)::int as desde,
       coalesce((select array_agg(c.comuna_id order by c.comuna_id) from cobertura c where c.prestador_id = p.id), '{}') as comunas,
       coalesce((select array_agg(pc.categoria_id order by pc.categoria_id) from prestador_categorias pc where pc.prestador_id = p.id), '{}') as categorias,
       (select count(*) from empresa_miembros m where m.empresa_id = p.id and m.activo and m.rol = 'tecnico')::int as n_tecnicos
  from prestadores p
 where p.estado_verificacion = 'aprobado' or p.id in (select mis_prestadores()) or es_admin();

-- Reseñas con el nombre del autor abreviado (Paula M.), sin exponer su cuenta.
create view resenas_publicas with (security_barrier) as
select r.solicitud_id, r.prestador_id, r.puntaje, r.comentario, r.creado_en,
       split_part(u.nombre, ' ', 1)
         || coalesce(' ' || left(nullif(split_part(u.nombre, ' ', 2), ''), 1) || '.', '') as autor
  from resenas r join usuarios u on u.id = r.autor_id
 where r.visible;

-- Nombres de las personas con las que el usuario trata: clientes y técnicos de sus solicitudes
-- y miembros de su empresa. Solo el nombre: teléfono y correo no salen de usuarios.
create view contrapartes with (security_barrier) as
select u.id, u.nombre
  from usuarios u
 where u.id = auth.uid()
    or es_admin()
    or exists (select 1 from solicitudes s
                where (s.cliente_id = u.id or s.tecnico_id = u.id)
                  and (s.cliente_id = auth.uid() or s.tecnico_id = auth.uid()
                       or s.prestador_id in (select mis_prestadores())))
    or exists (select 1 from empresa_miembros m
                where m.usuario_id = u.id and m.empresa_id in (select mis_prestadores()));

-- Equipo de las empresas que administra el usuario (para asignar técnicos).
create view mi_equipo with (security_barrier) as
select m.empresa_id, m.usuario_id, u.nombre, m.rol, m.activo
  from empresa_miembros m join usuarios u on u.id = m.usuario_id
 where m.empresa_id in (select mis_prestadores()) or es_admin();

grant select on prestadores_publicos, resenas_publicas to anon, authenticated;
grant select on contrapartes, mi_equipo to authenticated;
revoke all on contrapartes, mi_equipo from anon;

-- La vista materializada del catálogo no admite RLS: solo tiene datos públicos.
grant select on catalogo_busqueda to anon, authenticated;

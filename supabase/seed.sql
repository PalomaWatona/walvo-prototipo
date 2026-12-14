-- Datos de ejemplo de Walvo para Supabase. Generado por scripts/generar-seed.mjs desde js/data.js: no lo edites a mano.
-- Ningún nombre ni RUT corresponde a personas o empresas reales.
--
-- Las cuentas de demostración (todas terminan en @walvo.test) se crean con una clave al azar que nadie conoce,
-- porque el repositorio es público. Para entrar con ellas, ponles una clave tuya en el SQL Editor (ver README).
-- Bórralas antes de cargar datos reales.

do $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.correo,
         extensions.crypt(encode(extensions.gen_random_bytes(24), 'base64'), extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', u.nombre), now(), now(), '', '', '', ''
    from (values
      ('4a873187-d7ff-4528-8956-04404b97dcb9'::uuid, 'Equipo Walvo', 'admin@walvo.test'),
      ('d9392228-85d3-4435-8388-f519d68ce9e1'::uuid, 'Camila Rojas', 'cliente@walvo.test'),
      ('e0ae8dee-c2a8-43c6-8f2f-2e890cc8daa5'::uuid, 'Carolina Vidal', 'empresa@walvo.test'),
      ('c1785738-7310-4cf8-83a0-fa90c3783d80'::uuid, 'Jorge Muñoz', 'jorge.munoz@walvo.test'),
      ('2950c570-af7c-4fcc-8eaf-f2e7df63e2ec'::uuid, 'Daniela Soto', 'daniela.soto@walvo.test'),
      ('a3128e15-9e28-47b9-8192-f255f3fed82b'::uuid, 'Luis Herrera', 'luis.herrera@walvo.test'),
      ('8967f063-69b7-487d-8917-82762293100f'::uuid, 'Valentina Paredes', 'valentina.paredes@walvo.test'),
      ('349a9229-740e-4d7f-8ffc-75028c11bb92'::uuid, 'Ignacio Torres', 'ignacio.torres@walvo.test'),
      ('9302b531-d9fe-48f0-806c-5277f16cce1f'::uuid, 'Matías Rojas', 'matias.rojas@walvo.test'),
      ('b5583cb5-3262-4f8c-89f9-5b1db77db49c'::uuid, 'Felipe Contreras', 'felipe.contreras@walvo.test'),
      ('75a72bd4-d592-40e4-86de-b9b0368865ec'::uuid, 'Camilo Fuentes', 'camilo.fuentes@walvo.test'),
      ('a92d0e84-930e-45e0-8000-5296b2697483'::uuid, 'Patricia Reyes', 'patricia.reyes@walvo.test'),
      ('d45cf130-9df3-4be5-84fe-1b5cba516b22'::uuid, 'Rodrigo Vera', 'rodrigo.vera@walvo.test'),
      ('518622c3-3ea5-41a9-8969-700cbacaeeb8'::uuid, 'Pamela Núñez', 'pamela.nunez@walvo.test'),
      ('20c87563-ad71-475f-8f59-94f4fdcb67b0'::uuid, 'Francisca Leiva', 'francisca.leiva@walvo.test'),
      ('8bb92350-6eb9-4187-83d7-eebfccbecd35'::uuid, 'Andrés Bravo', 'andres.bravo@walvo.test'),
      ('dc9ca646-04de-41b2-89b9-298858837d40'::uuid, 'Dra. Ignacia Bravo', 'dra.ignacia.bravo@walvo.test'),
      ('bffc5944-f7bd-403c-8324-f018ec486514'::uuid, 'Dr. Martín Silva', 'dr.martin.silva@walvo.test'),
      ('143bd3b6-3024-4f5a-8000-ef1c929c3b32'::uuid, 'Rosa Medina', 'rosa.medina@walvo.test'),
      ('1db606a7-3352-405c-8e75-c4ea3f951d29'::uuid, 'Equipo de montaje', 'equipo.de.montaje@walvo.test'),
      ('a3916105-b863-4442-8bc4-52d2bf18729c'::uuid, 'Tomás Araya', 'tomas.araya@walvo.test'),
      ('370476a6-1964-4ac1-8c24-93443e063003'::uuid, 'Pedro Díaz', 'pedro.diaz@walvo.test'),
      ('03150e25-8e40-4f7f-8a70-c4dcad1cb173'::uuid, 'Andrea Vidal', 'andrea.vidal@walvo.test'),
      ('a4564d89-c59d-469b-8296-35e2f299d393'::uuid, 'Marcela Pinto', 'marcela.pinto@walvo.test'),
      ('69d0e485-3c5a-440e-81f5-d2037694cb91'::uuid, 'Paula M.', 'paula.m@walvo.test'),
      ('61b429ba-458f-4ab3-8a26-953998b4359b'::uuid, 'Ricardo T.', 'ricardo.t@walvo.test'),
      ('5fd1f9b1-be1b-479b-8dc6-9d37c420f36e'::uuid, 'Josefa A.', 'josefa.a@walvo.test'),
      ('7974053d-6d9e-469e-875d-8109d72ae85b'::uuid, 'Hernán V.', 'hernan.v@walvo.test'),
      ('2dd7ca25-95c0-4924-830e-2a73384d83a0'::uuid, 'Diego P.', 'diego.p@walvo.test'),
      ('5a43ed40-a7a7-4a2f-8b04-50a085eee686'::uuid, 'Lorena S.', 'lorena.s@walvo.test'),
      ('c046939a-723a-48f9-835d-efdeaaaaf861'::uuid, 'Antonia G.', 'antonia.g@walvo.test'),
      ('47620405-a4c5-4d3e-8bed-a79d52b2c366'::uuid, 'Sergio L.', 'sergio.l@walvo.test'),
      ('28676bed-0c29-4b9b-8d7d-508c313e72af'::uuid, 'Empresa Andes', 'empresa.andes@walvo.test'),
      ('62875719-4a7a-4ea7-808b-0e4ea15b5fae'::uuid, 'Mónica F.', 'monica.f@walvo.test'),
      ('75a7bad7-96d5-45ae-861c-3e2708db747a'::uuid, 'Contacto Lavados Express SpA', 'contacto.lavados.express.spa@walvo.test'),
      ('4395be69-4d3e-4bf5-8328-1c432dd2fc2a'::uuid, 'Rocío Castillo', 'rocio.castillo@walvo.test')
    ) as u (id, nombre, correo);

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text,
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
    from auth.users u where u.email like '%@walvo.test';
end $$;

-- Las filas de usuarios las crea el trigger al_crear_cuenta. El equipo de Walvo es administrador:
update usuarios set es_admin = true where correo = 'admin@walvo.test';

insert into comunas (id, nombre, region) values
  (6101, 'Rancagua', 'Libertador General Bernardo O''Higgins'),
  (6108, 'Machalí', 'Libertador General Bernardo O''Higgins'),
  (6106, 'Graneros', 'Libertador General Bernardo O''Higgins'),
  (13201, 'Puente Alto', 'Metropolitana de Santiago'),
  (13110, 'La Florida', 'Metropolitana de Santiago'),
  (13120, 'Ñuñoa', 'Metropolitana de Santiago'),
  (13123, 'Providencia', 'Metropolitana de Santiago'),
  (13114, 'Las Condes', 'Metropolitana de Santiago');

insert into categorias (nombre, slug, descripcion, permite_urgencia) values
  ('Hogar y limpieza', 'aseo', 'Aseo por bloques, tapices, vidrios, sanitización', false),
  ('Mascotas', 'mascotas', 'Peluquería móvil, vacunas, microchip', false),
  ('Belleza y bienestar', 'belleza', 'Manicure, barbería, masajes', false),
  ('Automotriz', 'auto', 'Lavado móvil, aceite, batería', true),
  ('Eventos y clases', 'eventos', 'Coffee break, clases particulares', false),
  ('Reparaciones del hogar', 'reparaciones', 'Gasfitería, electricidad, cerrajería, pintura', true),
  ('Armado e instalación', 'armado', 'Muebles, cortinas, repisas, TV, aire acondicionado', false),
  ('Fletes y mudanzas', 'fletes', 'Traslados pequeños y mudanzas', false),
  ('Veterinaria a domicilio', 'veterinaria', 'Consultas y urgencias veterinarias', true);

insert into motivos_garantia (codigo, categoria_id, orden, texto) values
  ('aseo_incompleto', (select id from categorias where slug = 'aseo'), 1, 'No se hizo todo lo que incluía el servicio'),
  ('aseo_calidad', (select id from categorias where slug = 'aseo'), 2, 'Quedó sucio o mal terminado'),
  ('aseo_danos', (select id from categorias where slug = 'aseo'), 3, 'Se dañó, manchó o perdió algo de mi casa'),
  ('aseo_productos', (select id from categorias where slug = 'aseo'), 4, 'Usaron productos o equipos inadecuados'),
  ('aseo_tiempo', (select id from categorias where slug = 'aseo'), 5, 'Trabajaron menos tiempo del contratado'),
  ('mascotas_incompleto', (select id from categorias where slug = 'mascotas'), 1, 'No se hizo todo lo que incluía el servicio'),
  ('mascotas_resultado', (select id from categorias where slug = 'mascotas'), 2, 'El baño, corte o arreglo quedó mal'),
  ('mascotas_salud', (select id from categorias where slug = 'mascotas'), 3, 'Mi mascota quedó con una herida, irritación o malestar'),
  ('mascotas_procedimiento', (select id from categorias where slug = 'mascotas'), 4, 'Hubo un error en la vacuna, el microchip u otro procedimiento'),
  ('mascotas_trato', (select id from categorias where slug = 'mascotas'), 5, 'Trataron mal a mi mascota o dañaron algo'),
  ('belleza_incompleto', (select id from categorias where slug = 'belleza'), 1, 'No se hizo todo lo que incluía el servicio o duró menos'),
  ('belleza_resultado', (select id from categorias where slug = 'belleza'), 2, 'El resultado no es el que acordamos o duró muy poco'),
  ('belleza_salud', (select id from categorias where slug = 'belleza'), 3, 'Tuve una herida, quemadura, alergia u otra reacción'),
  ('belleza_higiene', (select id from categorias where slug = 'belleza'), 4, 'Los materiales o equipos no estaban limpios'),
  ('belleza_productos', (select id from categorias where slug = 'belleza'), 5, 'Usaron productos distintos, vencidos o de mala calidad'),
  ('auto_incompleto', (select id from categorias where slug = 'auto'), 1, 'No se hizo todo lo que incluía el servicio'),
  ('auto_calidad', (select id from categorias where slug = 'auto'), 2, 'El lavado o el trabajo quedó mal hecho'),
  ('auto_danos', (select id from categorias where slug = 'auto'), 3, 'Mi vehículo quedó con rayas, golpes u otro daño'),
  ('auto_falla', (select id from categorias where slug = 'auto'), 4, 'Mi vehículo presenta una falla después del servicio'),
  ('auto_repuestos', (select id from categorias where slug = 'auto'), 5, 'Los repuestos o insumos son distintos o vienen con fallas'),
  ('eventos_incompleto', (select id from categorias where slug = 'eventos'), 1, 'No se entregó todo lo contratado'),
  ('eventos_calidad', (select id from categorias where slug = 'eventos'), 2, 'Los alimentos o materiales estaban en mal estado o eran de mala calidad'),
  ('eventos_contenido', (select id from categorias where slug = 'eventos'), 3, 'La clase o actividad no fue la acordada'),
  ('eventos_tiempo', (select id from categorias where slug = 'eventos'), 4, 'Duró menos de lo contratado o empezó muy tarde'),
  ('eventos_danos', (select id from categorias where slug = 'eventos'), 5, 'Se dañó, manchó o perdió algo del lugar o de mis cosas'),
  ('reparaciones_incompleto', (select id from categorias where slug = 'reparaciones'), 1, 'No se hizo todo lo que incluía el servicio'),
  ('reparaciones_falla', (select id from categorias where slug = 'reparaciones'), 2, 'Lo que repararon sigue fallando o volvió a fallar'),
  ('reparaciones_calidad', (select id from categorias where slug = 'reparaciones'), 3, 'El trabajo quedó mal hecho o mal terminado'),
  ('reparaciones_danos', (select id from categorias where slug = 'reparaciones'), 4, 'Se dañó, manchó o perdió algo de mi casa'),
  ('reparaciones_materiales', (select id from categorias where slug = 'reparaciones'), 5, 'Los materiales o repuestos son distintos o vienen con fallas'),
  ('armado_incompleto', (select id from categorias where slug = 'armado'), 1, 'No se armó o instaló todo lo contratado'),
  ('armado_firmeza', (select id from categorias where slug = 'armado'), 2, 'Quedó suelto, inestable o mal nivelado'),
  ('armado_funcionamiento', (select id from categorias where slug = 'armado'), 3, 'No funciona bien por cómo lo armaron o instalaron'),
  ('armado_danos', (select id from categorias where slug = 'armado'), 4, 'Se dañó, rayó o perdió algo de mi casa o de lo que armaron'),
  ('armado_ubicacion', (select id from categorias where slug = 'armado'), 5, 'No quedó en el lugar, la altura o la forma acordada'),
  ('fletes_incompleto', (select id from categorias where slug = 'fletes'), 1, 'No se trasladó todo lo contratado'),
  ('fletes_danos', (select id from categorias where slug = 'fletes'), 2, 'Algo llegó roto, rayado o dañado'),
  ('fletes_perdida', (select id from categorias where slug = 'fletes'), 3, 'Se perdió algo en el traslado'),
  ('fletes_inmueble', (select id from categorias where slug = 'fletes'), 4, 'Dañaron paredes, puertas, pisos o escaleras al cargar o descargar'),
  ('fletes_tiempo', (select id from categorias where slug = 'fletes'), 5, 'Llegaron con mucho retraso o no cumplieron el horario acordado'),
  ('veterinaria_incompleto', (select id from categorias where slug = 'veterinaria'), 1, 'No se hizo todo lo que incluía la consulta'),
  ('veterinaria_retraso', (select id from categorias where slug = 'veterinaria'), 2, 'Llegaron con mucho retraso a la hora acordada'),
  ('veterinaria_salud', (select id from categorias where slug = 'veterinaria'), 3, 'Mi mascota quedó con una herida o malestar por la atención'),
  ('veterinaria_medicamento', (select id from categorias where slug = 'veterinaria'), 4, 'Hubo un error en un medicamento, su dosis o un procedimiento'),
  ('veterinaria_documentos', (select id from categorias where slug = 'veterinaria'), 5, 'No me entregaron la receta, el informe o el comprobante')
on conflict (codigo) do nothing;

-- Prestadores verificados
insert into prestadores (id, tipo, rut, nombre_visible, descripcion, estado_verificacion, creado_en) values
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', 'empresa', '77.111.222-3', 'Brillo Hogar SpA', 'Empresa de aseo residencial con técnicos propios capacitados. Insumos y equipos incluidos en cada servicio.', 'aprobado', make_timestamptz(2019, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('46abeb2a-7aad-469d-80e6-b952ef779752', 'independiente', '19.876.543-2', 'Valentina Paredes', 'Peluquera canina certificada. Atiendo a domicilio en furgón equipado con agua caliente y secado.', 'aprobado', make_timestamptz(2021, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b', 'empresa', '77.333.444-5', 'AutoSpa Móvil Ltda.', 'Lavado y mantención de vehículos donde lo tengas estacionado. Usamos productos biodegradables.', 'aprobado', make_timestamptz(2018, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('9b1df5f1-a09d-431e-81cb-f6fe817849c6', 'independiente', '18.765.432-1', 'Camilo Fuentes', 'Barbero con 6 años de experiencia. Llevo todo lo necesario para atender en tu casa.', 'aprobado', make_timestamptz(2022, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37', 'empresa', '77.555.666-7', 'Sanitiza Valle SpA', 'Sanitización y control de plagas con certificado de aplicación y productos autorizados.', 'aprobado', make_timestamptz(2016, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('b6c2cbb9-08ae-46fa-8696-41cbfeda733a', 'independiente', '17.654.321-K', 'Francisca Leiva', 'Manicurista y masoterapeuta. Camilla portátil y materiales esterilizados.', 'aprobado', make_timestamptz(2020, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', 'empresa', '77.777.888-9', 'VetMóvil Patitas SpA', 'Veterinarios a domicilio para vacunas, microchip y desparasitación. Entregamos certificado.', 'aprobado', make_timestamptz(2017, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('24cbea47-3585-4ac7-8773-fa0387c3d247', 'empresa', '77.999.000-1', 'Sabores del Valle Banquetería', 'Banquetería para reuniones y celebraciones. Incluye montaje, vajilla y retiro.', 'aprobado', make_timestamptz(2015, 3, 1, 10, 0, 0, 'America/Santiago')),
  ('1283e5d5-c5c7-4a37-8b23-7835b06def0b', 'independiente', '20.123.456-7', 'Tomás Araya', 'Profesor de matemáticas. Clases para enseñanza media y preparación de la PAES.', 'aprobado', make_timestamptz(2023, 3, 1, 10, 0, 0, 'America/Santiago'));

insert into independientes (prestador_id, usuario_id) values
  ('46abeb2a-7aad-469d-80e6-b952ef779752', '8967f063-69b7-487d-8917-82762293100f'),
  ('9b1df5f1-a09d-431e-81cb-f6fe817849c6', '75a72bd4-d592-40e4-86de-b9b0368865ec'),
  ('b6c2cbb9-08ae-46fa-8696-41cbfeda733a', '20c87563-ad71-475f-8f59-94f4fdcb67b0'),
  ('1283e5d5-c5c7-4a37-8b23-7835b06def0b', 'a3916105-b863-4442-8bc4-52d2bf18729c');

insert into empresas (prestador_id, razon_social, representante) values
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', 'Brillo Hogar SpA', 'Carolina Vidal'),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b', 'AutoSpa Móvil Ltda.', 'Ignacio Torres'),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37', 'Sanitiza Valle SpA', 'Patricia Reyes'),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', 'VetMóvil Patitas SpA', 'Andrés Bravo'),
  ('24cbea47-3585-4ac7-8773-fa0387c3d247', 'Sabores del Valle Banquetería', 'Rosa Medina');

insert into empresa_miembros (empresa_id, usuario_id, rol) values
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', 'e0ae8dee-c2a8-43c6-8f2f-2e890cc8daa5', 'administrador'),
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', 'c1785738-7310-4cf8-83a0-fa90c3783d80', 'tecnico'),
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', '2950c570-af7c-4fcc-8eaf-f2e7df63e2ec', 'tecnico'),
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', 'a3128e15-9e28-47b9-8192-f255f3fed82b', 'tecnico'),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b', '349a9229-740e-4d7f-8ffc-75028c11bb92', 'administrador'),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b', '9302b531-d9fe-48f0-806c-5277f16cce1f', 'tecnico'),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b', 'b5583cb5-3262-4f8c-89f9-5b1db77db49c', 'tecnico'),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37', 'a92d0e84-930e-45e0-8000-5296b2697483', 'administrador'),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37', 'd45cf130-9df3-4be5-84fe-1b5cba516b22', 'tecnico'),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37', '518622c3-3ea5-41a9-8969-700cbacaeeb8', 'tecnico'),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', '8bb92350-6eb9-4187-83d7-eebfccbecd35', 'administrador'),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', 'dc9ca646-04de-41b2-89b9-298858837d40', 'tecnico'),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', 'bffc5944-f7bd-403c-8324-f018ec486514', 'tecnico'),
  ('24cbea47-3585-4ac7-8773-fa0387c3d247', '143bd3b6-3024-4f5a-8000-ef1c929c3b32', 'administrador'),
  ('24cbea47-3585-4ac7-8773-fa0387c3d247', '1db606a7-3352-405c-8e75-c4ea3f951d29', 'tecnico');

insert into cobertura (comuna_id, prestador_id) values
  (6101, 'fec9c0d3-87e5-478c-820d-cd93d85de877'),
  (6108, 'fec9c0d3-87e5-478c-820d-cd93d85de877'),
  (6106, 'fec9c0d3-87e5-478c-820d-cd93d85de877'),
  (6101, '46abeb2a-7aad-469d-80e6-b952ef779752'),
  (6108, '46abeb2a-7aad-469d-80e6-b952ef779752'),
  (6101, 'd553555b-1188-4c7c-884e-8bd26c24d06b'),
  (6106, 'd553555b-1188-4c7c-884e-8bd26c24d06b'),
  (13201, 'd553555b-1188-4c7c-884e-8bd26c24d06b'),
  (13110, 'd553555b-1188-4c7c-884e-8bd26c24d06b'),
  (13201, '9b1df5f1-a09d-431e-81cb-f6fe817849c6'),
  (13110, '9b1df5f1-a09d-431e-81cb-f6fe817849c6'),
  (13120, '9b1df5f1-a09d-431e-81cb-f6fe817849c6'),
  (6101, 'a364cffe-b651-4b1d-8732-5562ae01ed37'),
  (6108, 'a364cffe-b651-4b1d-8732-5562ae01ed37'),
  (6106, 'a364cffe-b651-4b1d-8732-5562ae01ed37'),
  (13123, 'a364cffe-b651-4b1d-8732-5562ae01ed37'),
  (13114, 'a364cffe-b651-4b1d-8732-5562ae01ed37'),
  (13120, 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a'),
  (13123, 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a'),
  (13114, 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a'),
  (6101, '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  (6108, '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  (13201, '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  (13110, '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  (13120, '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'),
  (6101, '24cbea47-3585-4ac7-8773-fa0387c3d247'),
  (6108, '24cbea47-3585-4ac7-8773-fa0387c3d247'),
  (6106, '24cbea47-3585-4ac7-8773-fa0387c3d247'),
  (13120, '1283e5d5-c5c7-4a37-8b23-7835b06def0b'),
  (13123, '1283e5d5-c5c7-4a37-8b23-7835b06def0b'),
  (13110, '1283e5d5-c5c7-4a37-8b23-7835b06def0b');

insert into prestador_categorias (prestador_id, categoria_id)
select p, c from (values
  ('fec9c0d3-87e5-478c-820d-cd93d85de877'::uuid, (select id from categorias where slug = 'aseo')),
  ('46abeb2a-7aad-469d-80e6-b952ef779752'::uuid, (select id from categorias where slug = 'mascotas')),
  ('d553555b-1188-4c7c-884e-8bd26c24d06b'::uuid, (select id from categorias where slug = 'auto')),
  ('9b1df5f1-a09d-431e-81cb-f6fe817849c6'::uuid, (select id from categorias where slug = 'belleza')),
  ('a364cffe-b651-4b1d-8732-5562ae01ed37'::uuid, (select id from categorias where slug = 'aseo')),
  ('b6c2cbb9-08ae-46fa-8696-41cbfeda733a'::uuid, (select id from categorias where slug = 'belleza')),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'::uuid, (select id from categorias where slug = 'mascotas')),
  ('2c7525e3-c7cf-425a-8b1b-6745fea3f1d6'::uuid, (select id from categorias where slug = 'veterinaria')),
  ('24cbea47-3585-4ac7-8773-fa0387c3d247'::uuid, (select id from categorias where slug = 'eventos')),
  ('1283e5d5-c5c7-4a37-8b23-7835b06def0b'::uuid, (select id from categorias where slug = 'eventos'))
) as v (p, c);

-- Catálogo
insert into servicios (id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, urgencia) values
  ('3e073ce7-6874-47cf-8851-e2ac99989e83', 'fec9c0d3-87e5-478c-820d-cd93d85de877', (select id from categorias where slug = 'aseo'), 'Aseo residencial, bloque de 4 horas', '1 técnico con insumos y equipos
Cocina, baños y dormitorios
Aspirado y trapeado de pisos
Retiro de basura', 32000, 'bloque_horas', 240, false),
  ('3070d140-e187-448c-8631-1db288ad4fd3', 'fec9c0d3-87e5-478c-820d-cd93d85de877', (select id from categorias where slug = 'aseo'), 'Aseo residencial, bloque de 8 horas', '2 técnicos con insumos y equipos
Limpieza profunda de cocina y baños
Interior de muebles y ventanas
Retiro de basura', 58000, 'bloque_horas', 480, false),
  ('5b0b9d0e-e399-4533-870a-a02b3af8e882', 'fec9c0d3-87e5-478c-820d-cd93d85de877', (select id from categorias where slug = 'aseo'), 'Lavado de sofá de 3 cuerpos', 'Aspirado previo
Lavado con inyección y extracción
Desmanchado
Secado rápido', 35000, 'unidad', 120, false),
  ('7a37aa3b-6155-43dc-84fd-be954295e27f', 'a364cffe-b651-4b1d-8732-5562ae01ed37', (select id from categorias where slug = 'aseo'), 'Sanitización de casa hasta 100 m²', 'Nebulización de todos los ambientes
Productos autorizados
Certificado de aplicación', 45000, 'tamano', 120, false),
  ('739e156b-ea43-404d-868e-d8e00f140361', 'fec9c0d3-87e5-478c-820d-cd93d85de877', (select id from categorias where slug = 'aseo'), 'Limpieza de vidrios (hasta 10 ventanas)', 'Vidrios por ambos lados
Marcos y rieles
Hasta segundo piso con acceso seguro', 25000, 'tamano', 120, false),
  ('b72e7c22-968e-470c-89fb-141f551efa72', '46abeb2a-7aad-469d-80e6-b952ef779752', (select id from categorias where slug = 'mascotas'), 'Peluquería canina, raza pequeña', 'Baño con shampoo hipoalergénico
Corte de pelo y uñas
Limpieza de oídos
Perfume', 18000, 'tamano', 90, false),
  ('8e2094c7-234e-4446-8468-a58bd9ac2cf8', '46abeb2a-7aad-469d-80e6-b952ef779752', (select id from categorias where slug = 'mascotas'), 'Peluquería canina, raza mediana', 'Baño con shampoo hipoalergénico
Corte de pelo y uñas
Limpieza de oídos
Perfume', 24000, 'tamano', 120, false),
  ('d73bb565-569c-4388-838b-720140efda8b', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', (select id from categorias where slug = 'mascotas'), 'Vacuna antirrábica a domicilio', 'Revisión general
Vacuna
Certificado de vacunación', 15000, 'unidad', 30, false),
  ('fd8e20d1-b90b-43d5-874e-b89032b49a21', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', (select id from categorias where slug = 'mascotas'), 'Microchip con registro', 'Implantación del microchip
Inscripción en el registro nacional
Certificado', 20000, 'unidad', 30, false),
  ('a466e0a4-990a-4828-8547-66a1213c9077', 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a', (select id from categorias where slug = 'belleza'), 'Manicure permanente', 'Limado y cutículas
Esmaltado permanente
Materiales esterilizados', 15000, 'servicio', 60, false),
  ('5e07317b-28df-4a5b-83c9-def75bd488ad', 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a', (select id from categorias where slug = 'belleza'), 'Masaje de relajación de 60 minutos', 'Camilla portátil
Aceites esenciales
Música ambiente', 30000, 'servicio', 60, false),
  ('6a9e9d19-6f6f-4b0f-8717-d37f7a7f6d2a', '9b1df5f1-a09d-431e-81cb-f6fe817849c6', (select id from categorias where slug = 'belleza'), 'Corte de pelo y barba a domicilio', 'Lavado
Corte a máquina y tijera
Perfilado de barba', 14000, 'persona', 45, false),
  ('a12e7f7e-e462-4a37-816f-52d94dba6b39', 'd553555b-1188-4c7c-884e-8bd26c24d06b', (select id from categorias where slug = 'auto'), 'Lavado completo de auto sedán', 'Lavado exterior a mano
Aspirado interior
Limpieza de vidrios y tablero
Brillo de neumáticos', 22000, 'tamano', 90, false),
  ('bafca5f5-c0be-445b-8819-b4677a42d2af', 'd553555b-1188-4c7c-884e-8bd26c24d06b', (select id from categorias where slug = 'auto'), 'Lavado completo de SUV o camioneta', 'Lavado exterior a mano
Aspirado interior
Limpieza de vidrios y tablero
Brillo de neumáticos', 28000, 'tamano', 120, false),
  ('29a8f5f7-e44a-4cc3-8b81-146d8f2ab36b', 'd553555b-1188-4c7c-884e-8bd26c24d06b', (select id from categorias where slug = 'auto'), 'Cambio de aceite y filtro (paquete cerrado)', 'Aceite sintético 5W-30
Filtro de aceite
Revisión de niveles
Retiro del aceite usado', 49000, 'servicio', 60, false),
  ('7d174d64-bf0e-4385-8c3c-0fae01878abb', '24cbea47-3585-4ac7-8773-fa0387c3d247', (select id from categorias where slug = 'eventos'), 'Coffee break para 20 personas', 'Café, té y jugos
Selección dulce y salada
Montaje y retiro
Vajilla', 90000, 'servicio', 60, false),
  ('cd788282-cc36-44d9-8cd3-2e8471b22912', '1283e5d5-c5c7-4a37-8b23-7835b06def0b', (select id from categorias where slug = 'eventos'), 'Clase particular de matemáticas', 'Clase presencial
Guía de ejercicios
Resumen por correo', 15000, 'clase', 60, false),
  ('34834f0b-a5bd-4fe7-8f1f-6ff953027a91', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', (select id from categorias where slug = 'veterinaria'), 'Consulta veterinaria de urgencia a domicilio', 'Examen clínico completo
Primeros auxilios y tratamiento inicial
Receta e informe por escrito
Derivación a clínica si hace falta', 35000, 'servicio', 60, true);

-- Solicitudes. El historial se carga tal cual, así que el trigger que lo escribe se pausa mientras tanto.
alter table solicitudes disable trigger solicitudes_evento;
alter table mensajes disable trigger mensajes_tocar;

insert into solicitudes (id, cliente_id, servicio_id, tecnico_id, comuna_id, direccion, latitud, longitud, inicio_programado, estado,
                         codigo_conf_hash, acepta_antes_de, creado_en) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'd9392228-85d3-4435-8388-f519d68ce9e1', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', '9302b531-d9fe-48f0-806c-5277f16cce1f', 6101, 'Av. Ejemplo 123', -34.168012, -70.741035, ((current_date + -20 + time '11:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('4821', extensions.gen_salt('bf')), ((current_date - 22 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 22 + time '10:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'd9392228-85d3-4435-8388-f519d68ce9e1', '3e073ce7-6874-47cf-8851-e2ac99989e83', '2950c570-af7c-4fcc-8eaf-f2e7df63e2ec', 6108, 'Pasaje Los Aromos 45', -34.179204, -70.649118, ((current_date + -3 + time '09:00') at time zone 'America/Santiago'), 'garantia_vigente',
   extensions.crypt('7390', extensions.gen_salt('bf')), ((current_date - 5 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 5 + time '10:00') at time zone 'America/Santiago')),
  ('3810b713-b894-4838-87a8-616a790e3080', '370476a6-1964-4ac1-8c24-93443e063003', '3070d140-e187-448c-8631-1db288ad4fd3', null, 6101, 'Calle Ficticia 890, depto 31', -34.174488, -70.753026, ((current_date + 2 + time '10:00') at time zone 'America/Santiago'), 'pagado',
   extensions.crypt('2654', extensions.gen_salt('bf')), least(((current_date + time '08:00') at time zone 'America/Santiago'), now() - interval '10 minutes') + interval '24 hours', least(((current_date + time '08:00') at time zone 'America/Santiago'), now() - interval '10 minutes')),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', '5b0b9d0e-e399-4533-870a-a02b3af8e882', 'c1785738-7310-4cf8-83a0-fa90c3783d80', 6106, 'Villa Demo, casa 12', -34.066031, -70.729044, ((current_date + 1 + time '15:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('9017', extensions.gen_salt('bf')), ((current_date - 1 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'a4564d89-c59d-469b-8296-35e2f299d393', '5e07317b-28df-4a5b-83c9-def75bd488ad', '20c87563-ad71-475f-8f59-94f4fdcb67b0', 13120, 'Av. Demo 1500', -33.456102, -70.600417, ((current_date + -4 + time '18:00') at time zone 'America/Santiago'), 'en_disputa',
   extensions.crypt('5530', extensions.gen_salt('bf')), ((current_date - 6 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 6 + time '10:00') at time zone 'America/Santiago')),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', '370476a6-1964-4ac1-8c24-93443e063003', 'b72e7c22-968e-470c-89fb-141f551efa72', '8967f063-69b7-487d-8917-82762293100f', 6101, 'Dirección de ejemplo 1', -34.1748, -70.7494, ((current_date + 3 + time '10:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3100', extensions.gen_salt('bf')), ((current_date - 1 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', 'b72e7c22-968e-470c-89fb-141f551efa72', '8967f063-69b7-487d-8917-82762293100f', 6108, 'Dirección de ejemplo 2', -34.1806, -70.6464, ((current_date + 3 + time '11:30') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3237', extensions.gen_salt('bf')), ((current_date - 1 + time '10:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'a4564d89-c59d-469b-8296-35e2f299d393', '8e2094c7-234e-4446-8468-a58bd9ac2cf8', '8967f063-69b7-487d-8917-82762293100f', 6101, 'Dirección de ejemplo 3', -34.1668, -70.7494, ((current_date + 3 + time '15:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3374', extensions.gen_salt('bf')), ((current_date - 1 + time '11:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'a4564d89-c59d-469b-8296-35e2f299d393', '5e07317b-28df-4a5b-83c9-def75bd488ad', '20c87563-ad71-475f-8f59-94f4fdcb67b0', 13120, 'Dirección de ejemplo 4', -33.4609, -70.5925, ((current_date + 1 + time '11:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3511', extensions.gen_salt('bf')), ((current_date - 1 + time '12:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', '370476a6-1964-4ac1-8c24-93443e063003', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', '9302b531-d9fe-48f0-806c-5277f16cce1f', 6101, 'Dirección de ejemplo 5', -34.1708, -70.7494, ((current_date + 2 + time '09:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3648', extensions.gen_salt('bf')), ((current_date - 1 + time '13:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', 'b5583cb5-3262-4f8c-89f9-5b1db77db49c', 6106, 'Dirección de ejemplo 6', -34.0607, -70.7214, ((current_date + 2 + time '11:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3785', extensions.gen_salt('bf')), ((current_date - 1 + time '14:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', '370476a6-1964-4ac1-8c24-93443e063003', 'cd788282-cc36-44d9-8cd3-2e8471b22912', 'a3916105-b863-4442-8bc4-52d2bf18729c', 13120, 'Dirección de ejemplo 7', -33.4609, -70.6025, ((current_date + 4 + time '17:00') at time zone 'America/Santiago'), 'aceptado',
   extensions.crypt('3922', extensions.gen_salt('bf')), ((current_date - 1 + time '15:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', '69d0e485-3c5a-440e-81f5-d2037694cb91', '3e073ce7-6874-47cf-8851-e2ac99989e83', 'c1785738-7310-4cf8-83a0-fa90c3783d80', 6101, 'Dirección de ejemplo', null, null, ((current_date + -13 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('1000', extensions.gen_salt('bf')), ((current_date - 15 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 15 + time '09:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', '61b429ba-458f-4ab3-8a26-953998b4359b', '3e073ce7-6874-47cf-8851-e2ac99989e83', 'c1785738-7310-4cf8-83a0-fa90c3783d80', 6101, 'Dirección de ejemplo', null, null, ((current_date + -31 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('8919', extensions.gen_salt('bf')), ((current_date - 33 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 33 + time '09:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', '5fd1f9b1-be1b-479b-8dc6-9d37c420f36e', 'b72e7c22-968e-470c-89fb-141f551efa72', '8967f063-69b7-487d-8917-82762293100f', 6101, 'Dirección de ejemplo', null, null, ((current_date + -9 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('7838', extensions.gen_salt('bf')), ((current_date - 11 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 11 + time '09:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', '7974053d-6d9e-469e-875d-8109d72ae85b', 'a12e7f7e-e462-4a37-816f-52d94dba6b39', '9302b531-d9fe-48f0-806c-5277f16cce1f', 6101, 'Dirección de ejemplo', null, null, ((current_date + -46 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('5676', extensions.gen_salt('bf')), ((current_date - 48 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 48 + time '09:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', '2dd7ca25-95c0-4924-830e-2a73384d83a0', '6a9e9d19-6f6f-4b0f-8717-d37f7a7f6d2a', '75a72bd4-d592-40e4-86de-b9b0368865ec', 13201, 'Dirección de ejemplo', null, null, ((current_date + -6 + time '10:00') at time zone 'America/Santiago'), 'garantia_vigente',
   extensions.crypt('4595', extensions.gen_salt('bf')), ((current_date - 8 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 8 + time '09:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', '5a43ed40-a7a7-4a2f-8b04-50a085eee686', '7a37aa3b-6155-43dc-84fd-be954295e27f', 'd45cf130-9df3-4be5-84fe-1b5cba516b22', 6101, 'Dirección de ejemplo', null, null, ((current_date + -17 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('3514', extensions.gen_salt('bf')), ((current_date - 19 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 19 + time '09:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'c046939a-723a-48f9-835d-efdeaaaaf861', 'a466e0a4-990a-4828-8547-66a1213c9077', '20c87563-ad71-475f-8f59-94f4fdcb67b0', 13120, 'Dirección de ejemplo', null, null, ((current_date + -10 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('2433', extensions.gen_salt('bf')), ((current_date - 12 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 12 + time '09:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', '47620405-a4c5-4d3e-8bed-a79d52b2c366', 'd73bb565-569c-4388-838b-720140efda8b', 'dc9ca646-04de-41b2-89b9-298858837d40', 6101, 'Dirección de ejemplo', null, null, ((current_date + -4 + time '10:00') at time zone 'America/Santiago'), 'garantia_vigente',
   extensions.crypt('1352', extensions.gen_salt('bf')), ((current_date - 6 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 6 + time '09:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', '28676bed-0c29-4b9b-8d7d-508c313e72af', '7d174d64-bf0e-4385-8c3c-0fae01878abb', '1db606a7-3352-405c-8e75-c4ea3f951d29', 6101, 'Dirección de ejemplo', null, null, ((current_date + -26 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('9271', extensions.gen_salt('bf')), ((current_date - 28 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 28 + time '09:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', '62875719-4a7a-4ea7-808b-0e4ea15b5fae', 'cd788282-cc36-44d9-8cd3-2e8471b22912', 'a3916105-b863-4442-8bc4-52d2bf18729c', 13120, 'Dirección de ejemplo', null, null, ((current_date + -15 + time '10:00') at time zone 'America/Santiago'), 'cerrado',
   extensions.crypt('8190', extensions.gen_salt('bf')), ((current_date - 17 + time '09:00') at time zone 'America/Santiago') + interval '24 hours', ((current_date - 17 + time '09:00') at time zone 'America/Santiago'));

insert into codigos_confirmacion (solicitud_id, codigo) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', '4821'),
  ('b4dea557-3cad-4104-8285-1285d57193f3', '7390'),
  ('3810b713-b894-4838-87a8-616a790e3080', '2654'),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', '9017'),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', '5530'),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', '3100'),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', '3237'),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', '3374'),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', '3511'),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', '3648'),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', '3785'),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', '3922'),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', '1000'),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', '8919'),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', '7838'),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', '5676'),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', '4595'),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', '3514'),
  ('77dec423-4df6-4130-8866-09f72758147c', '2433'),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', '1352'),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', '9271'),
  ('660a405b-3afb-4624-883b-b577757c1082', '8190');

insert into solicitud_eventos (solicitud_id, de_estado, a_estado, actor_id, nota, creado_en) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 22 + time '10:00') at time zone 'America/Santiago')),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'pagado', 'aceptado', null, null, ((current_date - 22 + time '12:00') at time zone 'America/Santiago')),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'aceptado', 'en_curso', null, null, ((current_date - 20 + time '11:00') at time zone 'America/Santiago')),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'en_curso', 'confirmado', null, null, ((current_date - 20 + time '13:00') at time zone 'America/Santiago')),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'confirmado', 'garantia_vigente', null, null, ((current_date - 20 + time '13:00') at time zone 'America/Santiago')),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'garantia_vigente', 'cerrado', null, 'Retención liberada al prestador.', ((current_date - 13 + time '10:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 5 + time '10:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'pagado', 'aceptado', null, null, ((current_date - 5 + time '15:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'aceptado', 'en_curso', null, null, ((current_date - 3 + time '09:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'en_curso', 'confirmado', null, null, ((current_date - 3 + time '13:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'confirmado', 'garantia_vigente', null, null, ((current_date - 3 + time '13:00') at time zone 'America/Santiago')),
  ('3810b713-b894-4838-87a8-616a790e3080', null, 'pagado', null, 'Pago guardado en custodia.', least(((current_date + time '08:00') at time zone 'America/Santiago'), now() - interval '10 minutes')),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', 'pagado', 'aceptado', null, null, ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 6 + time '10:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'pagado', 'aceptado', null, null, ((current_date - 6 + time '12:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'aceptado', 'en_curso', null, null, ((current_date - 4 + time '18:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'en_curso', 'confirmado', null, null, ((current_date - 4 + time '19:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'confirmado', 'garantia_vigente', null, null, ((current_date - 4 + time '19:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'garantia_vigente', 'en_disputa', null, 'Reclamo de garantía del cliente.', ((current_date - 3 + time '10:00') at time zone 'America/Santiago')),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'pagado', 'aceptado', null, 'Técnico asignado: Valentina Paredes.', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'pagado', 'aceptado', null, 'Técnico asignado: Francisca Leiva.', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', 'pagado', 'aceptado', null, 'Técnico asignado: Matías Rojas.', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', 'pagado', 'aceptado', null, 'Técnico asignado: Felipe Contreras.', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', 'pagado', 'aceptado', null, 'Técnico asignado: Tomás Araya.', ((current_date - 1 + time '16:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 15 + time '09:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'pagado', 'aceptado', null, null, ((current_date - 15 + time '11:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'aceptado', 'en_curso', null, null, ((current_date - 13 + time '10:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'en_curso', 'confirmado', null, null, ((current_date - 13 + time '12:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'confirmado', 'garantia_vigente', null, null, ((current_date - 13 + time '12:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 6 + time '12:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 33 + time '09:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'pagado', 'aceptado', null, null, ((current_date - 33 + time '11:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'aceptado', 'en_curso', null, null, ((current_date - 31 + time '10:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'en_curso', 'confirmado', null, null, ((current_date - 31 + time '12:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'confirmado', 'garantia_vigente', null, null, ((current_date - 31 + time '12:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 24 + time '12:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 11 + time '09:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'pagado', 'aceptado', null, null, ((current_date - 11 + time '11:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'aceptado', 'en_curso', null, null, ((current_date - 9 + time '10:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'en_curso', 'confirmado', null, null, ((current_date - 9 + time '12:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'confirmado', 'garantia_vigente', null, null, ((current_date - 9 + time '12:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 2 + time '12:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 48 + time '09:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'pagado', 'aceptado', null, null, ((current_date - 48 + time '11:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'aceptado', 'en_curso', null, null, ((current_date - 46 + time '10:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'en_curso', 'confirmado', null, null, ((current_date - 46 + time '12:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'confirmado', 'garantia_vigente', null, null, ((current_date - 46 + time '12:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 39 + time '12:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 8 + time '09:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', 'pagado', 'aceptado', null, null, ((current_date - 8 + time '11:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', 'aceptado', 'en_curso', null, null, ((current_date - 6 + time '10:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', 'en_curso', 'confirmado', null, null, ((current_date - 6 + time '12:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', 'confirmado', 'garantia_vigente', null, null, ((current_date - 6 + time '12:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 19 + time '09:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'pagado', 'aceptado', null, null, ((current_date - 19 + time '11:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'aceptado', 'en_curso', null, null, ((current_date - 17 + time '10:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'en_curso', 'confirmado', null, null, ((current_date - 17 + time '12:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'confirmado', 'garantia_vigente', null, null, ((current_date - 17 + time '12:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 10 + time '12:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 12 + time '09:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'pagado', 'aceptado', null, null, ((current_date - 12 + time '11:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'aceptado', 'en_curso', null, null, ((current_date - 10 + time '10:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'en_curso', 'confirmado', null, null, ((current_date - 10 + time '12:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'confirmado', 'garantia_vigente', null, null, ((current_date - 10 + time '12:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 3 + time '12:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 6 + time '09:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', 'pagado', 'aceptado', null, null, ((current_date - 6 + time '11:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', 'aceptado', 'en_curso', null, null, ((current_date - 4 + time '10:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', 'en_curso', 'confirmado', null, null, ((current_date - 4 + time '12:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', 'confirmado', 'garantia_vigente', null, null, ((current_date - 4 + time '12:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 28 + time '09:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'pagado', 'aceptado', null, null, ((current_date - 28 + time '11:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'aceptado', 'en_curso', null, null, ((current_date - 26 + time '10:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'en_curso', 'confirmado', null, null, ((current_date - 26 + time '12:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'confirmado', 'garantia_vigente', null, null, ((current_date - 26 + time '12:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 19 + time '12:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', null, 'pagado', null, 'Pago guardado en custodia.', ((current_date - 17 + time '09:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'pagado', 'aceptado', null, null, ((current_date - 17 + time '11:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'aceptado', 'en_curso', null, null, ((current_date - 15 + time '10:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'en_curso', 'confirmado', null, null, ((current_date - 15 + time '12:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'confirmado', 'garantia_vigente', null, null, ((current_date - 15 + time '12:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'garantia_vigente', 'cerrado', null, 'Sin reclamos: la garantía retenida se pagó al prestador.', ((current_date - 8 + time '12:00') at time zone 'America/Santiago'));

insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'simulado', 'sim-R-1001', 'Tarjeta de débito', 22000, 2640, 3300, 'aprobado', ((current_date - 22 + time '10:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'simulado', 'sim-R-1002', 'Tarjeta de crédito', 32000, 3840, 4800, 'aprobado', ((current_date - 5 + time '10:00') at time zone 'America/Santiago')),
  ('3810b713-b894-4838-87a8-616a790e3080', 'simulado', 'sim-R-1003', 'Dinero en cuenta', 58000, 6960, 8700, 'aprobado', least(((current_date + time '08:00') at time zone 'America/Santiago'), now() - interval '10 minutes')),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', 'simulado', 'sim-R-1004', 'Tarjeta de crédito', 35000, 4200, 5250, 'aprobado', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'simulado', 'sim-R-1005', 'Tarjeta de crédito', 30000, 3600, 4500, 'aprobado', ((current_date - 6 + time '10:00') at time zone 'America/Santiago')),
  ('d96425ab-483d-44d6-8380-996f0fce35c2', 'simulado', 'sim-R-1006', 'Tarjeta de crédito', 18000, 2160, 2700, 'aprobado', ((current_date - 1 + time '09:00') at time zone 'America/Santiago')),
  ('29f3daed-e5ea-45ea-8e86-3f3463d7f775', 'simulado', 'sim-R-1007', 'Tarjeta de crédito', 18000, 2160, 2700, 'aprobado', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1ced58f5-9332-4898-84a8-26984b0b9ec0', 'simulado', 'sim-R-1008', 'Tarjeta de crédito', 24000, 2880, 3600, 'aprobado', ((current_date - 1 + time '11:00') at time zone 'America/Santiago')),
  ('5d3ec3c1-2507-49c9-86ba-f01dd45e1e03', 'simulado', 'sim-R-1009', 'Tarjeta de crédito', 30000, 3600, 4500, 'aprobado', ((current_date - 1 + time '12:00') at time zone 'America/Santiago')),
  ('36c0dee2-19ef-4a08-8d21-db9d01725d9e', 'simulado', 'sim-R-1010', 'Tarjeta de crédito', 22000, 2640, 3300, 'aprobado', ((current_date - 1 + time '13:00') at time zone 'America/Santiago')),
  ('5bd80626-2bb8-493a-895c-9a82869d9690', 'simulado', 'sim-R-1011', 'Tarjeta de crédito', 22000, 2640, 3300, 'aprobado', ((current_date - 1 + time '14:00') at time zone 'America/Santiago')),
  ('075eec08-272a-4a1f-8ad9-98dd89e5e2ac', 'simulado', 'sim-R-1012', 'Tarjeta de crédito', 15000, 1800, 2250, 'aprobado', ((current_date - 1 + time '15:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'simulado', 'sim-resena-0', 'Tarjeta de crédito', 32000, 3840, 4800, 'aprobado', ((current_date - 15 + time '09:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'simulado', 'sim-resena-1', 'Tarjeta de crédito', 32000, 3840, 4800, 'aprobado', ((current_date - 33 + time '09:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', 'simulado', 'sim-resena-2', 'Tarjeta de crédito', 18000, 2160, 2700, 'aprobado', ((current_date - 11 + time '09:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'simulado', 'sim-resena-4', 'Tarjeta de crédito', 22000, 2640, 3300, 'aprobado', ((current_date - 48 + time '09:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', 'simulado', 'sim-resena-5', 'Tarjeta de crédito', 14000, 1680, 2100, 'aprobado', ((current_date - 8 + time '09:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'simulado', 'sim-resena-6', 'Tarjeta de crédito', 45000, 5400, 6750, 'aprobado', ((current_date - 19 + time '09:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'simulado', 'sim-resena-7', 'Tarjeta de crédito', 15000, 1800, 2250, 'aprobado', ((current_date - 12 + time '09:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', 'simulado', 'sim-resena-8', 'Tarjeta de crédito', 15000, 1800, 2250, 'aprobado', ((current_date - 6 + time '09:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', 'simulado', 'sim-resena-9', 'Tarjeta de crédito', 90000, 10800, 13500, 'aprobado', ((current_date - 28 + time '09:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', 'simulado', 'sim-resena-10', 'Tarjeta de crédito', 15000, 1800, 2250, 'aprobado', ((current_date - 17 + time '09:00') at time zone 'America/Santiago'));

insert into garantias (solicitud_id, vence_en, monto_retenido, estado) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', ((current_date - 20 + time '13:00') at time zone 'America/Santiago') + interval '7 days', 3300, 'liberada'),
  ('b4dea557-3cad-4104-8285-1285d57193f3', ((current_date - 3 + time '13:00') at time zone 'America/Santiago') + interval '7 days', 4800, 'vigente'),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', ((current_date - 4 + time '19:00') at time zone 'America/Santiago') + interval '7 days', 4500, 'reclamada'),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', ((current_date - 13 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 4800, 'liberada'),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', ((current_date - 31 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 4800, 'liberada'),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', ((current_date - 9 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 2700, 'liberada'),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', ((current_date - 46 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 3300, 'liberada'),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', ((current_date - 6 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 2100, 'vigente'),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', ((current_date - 17 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 6750, 'liberada'),
  ('77dec423-4df6-4130-8866-09f72758147c', ((current_date - 10 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 2250, 'liberada'),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', ((current_date - 4 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 2250, 'vigente'),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', ((current_date - 26 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 13500, 'liberada'),
  ('660a405b-3afb-4624-883b-b577757c1082', ((current_date - 15 + time '12:00') at time zone 'America/Santiago') + interval '7 days', 2250, 'liberada');

insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, estado, programada_para) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'd553555b-1188-4c7c-884e-8bd26c24d06b', 'servicio', 16060, 'pagada', (((current_date - 20 + time '13:00') at time zone 'America/Santiago'))::date + 1),
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'd553555b-1188-4c7c-884e-8bd26c24d06b', 'garantia', 3300, 'pagada', (((current_date - 20 + time '13:00') at time zone 'America/Santiago'))::date + 8),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'fec9c0d3-87e5-478c-820d-cd93d85de877', 'servicio', 23360, 'pagada', (((current_date - 3 + time '13:00') at time zone 'America/Santiago'))::date + 1),
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a', 'servicio', 21900, 'pagada', (((current_date - 4 + time '19:00') at time zone 'America/Santiago'))::date + 1),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'fec9c0d3-87e5-478c-820d-cd93d85de877', 'servicio', 23360, 'pagada', (((current_date - 13 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', 'fec9c0d3-87e5-478c-820d-cd93d85de877', 'garantia', 4800, 'pagada', (((current_date - 13 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'fec9c0d3-87e5-478c-820d-cd93d85de877', 'servicio', 23360, 'pagada', (((current_date - 31 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', 'fec9c0d3-87e5-478c-820d-cd93d85de877', 'garantia', 4800, 'pagada', (((current_date - 31 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', '46abeb2a-7aad-469d-80e6-b952ef779752', 'servicio', 13140, 'pagada', (((current_date - 9 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', '46abeb2a-7aad-469d-80e6-b952ef779752', 'garantia', 2700, 'pagada', (((current_date - 9 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'd553555b-1188-4c7c-884e-8bd26c24d06b', 'servicio', 16060, 'pagada', (((current_date - 46 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', 'd553555b-1188-4c7c-884e-8bd26c24d06b', 'garantia', 3300, 'pagada', (((current_date - 46 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', '9b1df5f1-a09d-431e-81cb-f6fe817849c6', 'servicio', 10220, 'pagada', (((current_date - 6 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'a364cffe-b651-4b1d-8732-5562ae01ed37', 'servicio', 32850, 'pagada', (((current_date - 17 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', 'a364cffe-b651-4b1d-8732-5562ae01ed37', 'garantia', 6750, 'pagada', (((current_date - 17 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('77dec423-4df6-4130-8866-09f72758147c', 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a', 'servicio', 10950, 'pagada', (((current_date - 10 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('77dec423-4df6-4130-8866-09f72758147c', 'b6c2cbb9-08ae-46fa-8696-41cbfeda733a', 'garantia', 2250, 'pagada', (((current_date - 10 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', '2c7525e3-c7cf-425a-8b1b-6745fea3f1d6', 'servicio', 10950, 'pagada', (((current_date - 4 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', '24cbea47-3585-4ac7-8773-fa0387c3d247', 'servicio', 65700, 'pagada', (((current_date - 26 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', '24cbea47-3585-4ac7-8773-fa0387c3d247', 'garantia', 13500, 'pagada', (((current_date - 26 + time '12:00') at time zone 'America/Santiago'))::date + 8),
  ('660a405b-3afb-4624-883b-b577757c1082', '1283e5d5-c5c7-4a37-8b23-7835b06def0b', 'servicio', 10950, 'pagada', (((current_date - 15 + time '12:00') at time zone 'America/Santiago'))::date + 1),
  ('660a405b-3afb-4624-883b-b577757c1082', '1283e5d5-c5c7-4a37-8b23-7835b06def0b', 'garantia', 2250, 'pagada', (((current_date - 15 + time '12:00') at time zone 'America/Santiago'))::date + 8);

-- Punto de partida de ejemplo (para la distancia y el costo del viaje que ve el prestador).
insert into prestador_ubicaciones (prestador_id, latitud, longitud, referencia, rendimiento_km_l) values
  ('fec9c0d3-87e5-478c-820d-cd93d85de877', -34.158034, -70.732015, 'Bodega de ejemplo en Rancagua', 9);

insert into mensajes (solicitud_id, emisor_id, texto, contiene_contacto, creado_en) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', '349a9229-740e-4d7f-8ffc-75028c11bb92', '¡Hola Camila! Llegamos a las 11:00 en punto.', false, ((current_date - 21 + time '10:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'd9392228-85d3-4435-8388-f519d68ce9e1', '¿Necesitan que tenga algún producto en la casa?', false, ((current_date - 5 + time '16:00') at time zone 'America/Santiago')),
  ('b4dea557-3cad-4104-8285-1285d57193f3', 'e0ae8dee-c2a8-43c6-8f2f-2e890cc8daa5', 'No, llevamos todo. Daniela llegará a las 9:00.', false, ((current_date - 5 + time '17:00') at time zone 'America/Santiago')),
  ('3810b713-b894-4838-87a8-616a790e3080', '370476a6-1964-4ac1-8c24-93443e063003', 'Hola, el departamento tiene 3 dormitorios y 2 baños.', false, least(((current_date + time '08:00') at time zone 'America/Santiago'), now() - interval '10 minutes')),
  ('b7b91e33-fa63-4181-8004-5d342c7ea29f', '03150e25-8e40-4f7f-8a70-c4dcad1cb173', 'Mejor escríbeme al [dato de contacto oculto]', true, ((current_date - 1 + time '12:00') at time zone 'America/Santiago'));

insert into reportes (solicitud_id, autor_id, tipo, motivo, motivo_garantia, creado_en) values
  ('206fa9be-96c5-415d-82ae-ff7e798c458d', 'a4564d89-c59d-469b-8296-35e2f299d393', 'reclamo_garantia', 'El masaje duró 35 minutos en vez de 60.', 'belleza_incompleto', ((current_date - 3 + time '10:00') at time zone 'America/Santiago'));

-- Horarios disponibles de ejemplo (las mismas reglas que js/data.js usa sin Supabase).
insert into servicio_horarios (servicio_id, fecha, desde, hasta)
select v.servicio, d.fecha, (r.x ->> 0)::time, (r.x ->> 1)::time
from (values
  ('3e073ce7-6874-47cf-8851-e2ac99989e83'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","18:00"]]'::jsonb),
  ('3070d140-e187-448c-8631-1db288ad4fd3'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","18:00"]]'::jsonb),
  ('5b0b9d0e-e399-4533-870a-a02b3af8e882'::uuid, array[1, 2, 3, 4, 5], '[["09:00","13:00"],["15:00","19:00"]]'::jsonb),
  ('7a37aa3b-6155-43dc-84fd-be954295e27f'::uuid, array[1, 3, 5], '[["09:00","17:00"]]'::jsonb),
  ('739e156b-ea43-404d-868e-d8e00f140361'::uuid, array[2, 4, 6], '[["09:00","13:00"]]'::jsonb),
  ('b72e7c22-968e-470c-89fb-141f551efa72'::uuid, array[2, 3, 4, 5, 6], '[["10:00","13:00"],["15:00","18:00"]]'::jsonb),
  ('8e2094c7-234e-4446-8468-a58bd9ac2cf8'::uuid, array[2, 3, 4, 5, 6], '[["10:00","13:00"],["15:00","18:00"]]'::jsonb),
  ('d73bb565-569c-4388-838b-720140efda8b'::uuid, array[1, 2, 3, 4, 5, 6], '[["09:00","14:00"]]'::jsonb),
  ('fd8e20d1-b90b-43d5-874e-b89032b49a21'::uuid, array[1, 2, 3, 4, 5, 6], '[["09:00","14:00"]]'::jsonb),
  ('a466e0a4-990a-4828-8547-66a1213c9077'::uuid, array[1, 2, 3, 4, 5], '[["11:00","19:00"]]'::jsonb),
  ('5e07317b-28df-4a5b-83c9-def75bd488ad'::uuid, array[1, 2, 3, 4, 5], '[["11:00","19:00"]]'::jsonb),
  ('6a9e9d19-6f6f-4b0f-8717-d37f7a7f6d2a'::uuid, array[2, 3, 4, 5, 6, 7], '[["10:00","14:00"],["16:00","20:00"]]'::jsonb),
  ('a12e7f7e-e462-4a37-816f-52d94dba6b39'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","13:00"],["15:00","19:00"]]'::jsonb),
  ('bafca5f5-c0be-445b-8819-b4677a42d2af'::uuid, array[1, 2, 3, 4, 5, 6], '[["08:00","13:00"],["15:00","19:00"]]'::jsonb),
  ('29a8f5f7-e44a-4cc3-8b81-146d8f2ab36b'::uuid, array[1, 2, 3, 4, 5], '[["09:00","13:00"]]'::jsonb),
  ('7d174d64-bf0e-4385-8c3c-0fae01878abb'::uuid, array[4, 5, 6], '[["08:00","12:00"],["15:00","19:00"]]'::jsonb),
  ('cd788282-cc36-44d9-8cd3-2e8471b22912'::uuid, array[1, 2, 3, 4, 5], '[["16:00","21:00"]]'::jsonb),
  ('34834f0b-a5bd-4fe7-8f1f-6ff953027a91'::uuid, array[1, 2, 3, 4, 5, 6, 7], '[["08:00","22:00"]]'::jsonb)
) as v (servicio, dias, rangos)
join servicios sv on sv.id = v.servicio
cross join generate_series(0, 27) as g (n)
cross join lateral (select (now() at time zone 'America/Santiago')::date + g.n as fecha) as d
cross join lateral jsonb_array_elements(v.rangos) as r (x)
where extract(isodow from d.fecha)::int = any (v.dias)
   or exists (select 1 from solicitudes so join servicios s2 on s2.id = so.servicio_id
              where s2.prestador_id = sv.prestador_id and so.estado in ('pagado', 'aceptado', 'en_curso')
                and (so.inicio_programado at time zone 'America/Santiago')::date = d.fecha)
on conflict do nothing;

update solicitudes s set ultimo_mensaje_en = m.ultimo from (select solicitud_id, max(creado_en) as ultimo from mensajes group by 1) m where m.solicitud_id = s.id;
alter table solicitudes enable trigger solicitudes_evento;
alter table mensajes enable trigger mensajes_tocar;

-- Reseñas: el trigger recalcula la calificación de cada prestador
insert into resenas (solicitud_id, autor_id, puntaje, comentario, creado_en) values
  ('66d2cf56-24da-47fa-8fc5-9feb99274e13', 'd9392228-85d3-4435-8388-f519d68ce9e1', 5, 'El auto quedó como nuevo y sin moverme de la casa.', ((current_date - 20 + time '10:00') at time zone 'America/Santiago')),
  ('d95997b2-1681-4f0e-86f9-b20a0bfb1c65', '69d0e485-3c5a-440e-81f5-d2037694cb91', 5, 'Llegaron puntuales y dejaron todo impecable.', ((current_date - 12 + time '10:00') at time zone 'America/Santiago')),
  ('2050204f-5ef6-4cfb-8a19-45941d26c320', '61b429ba-458f-4ab3-8a26-953998b4359b', 4, 'Muy buen trabajo, solo faltó el horno.', ((current_date - 30 + time '10:00') at time zone 'America/Santiago')),
  ('c3782fde-a59c-45d0-8daa-60ffe7484e25', '5fd1f9b1-be1b-479b-8dc6-9d37c420f36e', 5, 'Mi perrita quedó feliz y muy linda.', ((current_date - 8 + time '10:00') at time zone 'America/Santiago')),
  ('4b147526-9bb3-42c3-8fad-71012e7565c3', '7974053d-6d9e-469e-875d-8109d72ae85b', 4, 'Buen lavado, se demoraron un poco más de lo indicado.', ((current_date - 45 + time '10:00') at time zone 'America/Santiago')),
  ('2727ed6c-4d6a-47a3-8e09-b1b61c28f058', '2dd7ca25-95c0-4924-830e-2a73384d83a0', 5, 'Excelente corte, muy profesional.', ((current_date - 5 + time '10:00') at time zone 'America/Santiago')),
  ('b0c89e62-733d-4581-8d33-db08bbf919d3', '5a43ed40-a7a7-4a2f-8b04-50a085eee686', 5, 'Rápidos y me entregaron el certificado al tiro.', ((current_date - 16 + time '10:00') at time zone 'America/Santiago')),
  ('77dec423-4df6-4130-8866-09f72758147c', 'c046939a-723a-48f9-835d-efdeaaaaf861', 5, 'El mejor masaje que me han hecho.', ((current_date - 9 + time '10:00') at time zone 'America/Santiago')),
  ('853b023d-5d9c-46f2-8f57-2bb800edeb3c', '47620405-a4c5-4d3e-8bed-a79d52b2c366', 5, 'Muy cariñosos con mi gato, cero estrés.', ((current_date - 3 + time '10:00') at time zone 'America/Santiago')),
  ('86440acd-78b8-4443-80a6-2b14186fd59f', '28676bed-0c29-4b9b-8d7d-508c313e72af', 4, 'Todo rico y bien presentado.', ((current_date - 25 + time '10:00') at time zone 'America/Santiago')),
  ('660a405b-3afb-4624-883b-b577757c1082', '62875719-4a7a-4ea7-808b-0e4ea15b5fae', 5, 'Mi hijo subió harto sus notas.', ((current_date - 14 + time '10:00') at time zone 'America/Santiago'));

-- Postulaciones por revisar (los archivos de ejemplo no existen en Storage)
insert into prestadores (id, tipo, rut, nombre_visible, descripcion, estado_verificacion, creado_en) values
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'empresa', '77.246.810-2', 'Lavados Express SpA', 'Lavado de autos a domicilio, 4 técnicos.', 'pendiente', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6', 'independiente', '19.135.792-4', 'Rocío Castillo', 'Maquillaje y peinado para eventos.', 'pendiente', ((current_date - 2 + time '10:00') at time zone 'America/Santiago'));

insert into independientes (prestador_id, usuario_id) values
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6', '4395be69-4d3e-4bf5-8328-1c432dd2fc2a');

insert into empresas (prestador_id, razon_social) values
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'Lavados Express SpA');

insert into empresa_miembros (empresa_id, usuario_id, rol) values
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', '75a7bad7-96d5-45ae-861c-3e2708db747a', 'administrador');

insert into cobertura (comuna_id, prestador_id) values
  (6101, '1176ccf2-dbc2-40da-82ea-5fd69a94be6b'),
  (6108, '1176ccf2-dbc2-40da-82ea-5fd69a94be6b'),
  (13123, '137891a5-3a85-4caf-8b9f-fc0b50525ba6'),
  (13114, '137891a5-3a85-4caf-8b9f-fc0b50525ba6');

insert into prestador_categorias (prestador_id, categoria_id)
select p, c from (values
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b'::uuid, (select id from categorias where slug = 'auto')),
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6'::uuid, (select id from categorias where slug = 'belleza'))
) as v (p, c);

insert into documentos (prestador_id, tipo, archivo_path, subido_en) values
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'cedula', '1176ccf2-dbc2-40da-82ea-5fd69a94be6b/ejemplo-cedula.del.representante.pdf', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'selfie', '1176ccf2-dbc2-40da-82ea-5fd69a94be6b/ejemplo-selfie.pdf', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'antecedentes', '1176ccf2-dbc2-40da-82ea-5fd69a94be6b/ejemplo-antecedentes.pdf', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'rut', '1176ccf2-dbc2-40da-82ea-5fd69a94be6b/ejemplo-rut.de.la.empresa.pdf', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('1176ccf2-dbc2-40da-82ea-5fd69a94be6b', 'inicio', '1176ccf2-dbc2-40da-82ea-5fd69a94be6b/ejemplo-inicio.de.actividades.pdf', ((current_date - 1 + time '10:00') at time zone 'America/Santiago')),
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6', 'cedula', '137891a5-3a85-4caf-8b9f-fc0b50525ba6/ejemplo-cedula.ambos.lados.pdf', ((current_date - 2 + time '10:00') at time zone 'America/Santiago')),
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6', 'selfie', '137891a5-3a85-4caf-8b9f-fc0b50525ba6/ejemplo-selfie.pdf', ((current_date - 2 + time '10:00') at time zone 'America/Santiago')),
  ('137891a5-3a85-4caf-8b9f-fc0b50525ba6', 'antecedentes', '137891a5-3a85-4caf-8b9f-fc0b50525ba6/ejemplo-antecedentes.pdf', ((current_date - 2 + time '10:00') at time zone 'America/Santiago'));

-- Saldo en Walvo de ejemplo
insert into recargas (id, usuario_id, medio, monto_clp, estado, referencia, creado_en, resuelta_en) values
  ('1137b661-e470-41e2-80fa-04812b580510', 'd9392228-85d3-4435-8388-f519d68ce9e1', 'transferencia', 30000, 'aprobada', 'Camila Rojas', ((current_date - 3 + time '10:00') at time zone 'America/Santiago'), ((current_date - 3 + time '10:00') at time zone 'America/Santiago'));
insert into movimientos_saldo (usuario_id, tipo, monto_clp, saldo_despues, recarga_id, nota, creado_en) values
  ('d9392228-85d3-4435-8388-f519d68ce9e1', 'recarga', 30000, 30000, '1137b661-e470-41e2-80fa-04812b580510', 'Recarga por transferencia', ((current_date - 3 + time '10:00') at time zone 'America/Santiago'));

refresh materialized view catalogo_busqueda;
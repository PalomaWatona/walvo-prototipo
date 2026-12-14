// Datos ficticios del prototipo de Walvo. Ningún nombre ni RUT corresponde a personas o empresas reales.

function diasDesdeHoy(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function momentoHace(dias, hora = 10) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  d.setHours(hora, 0, 0, 0);
  return d.toISOString();
}

const CATEGORIAS = [
  { id: 'aseo', nombre: 'Hogar y limpieza', icono: '🧹', desc: 'Aseo por bloques, tapices, vidrios, sanitización' },
  { id: 'mascotas', nombre: 'Mascotas', icono: '🐾', desc: 'Peluquería móvil, vacunas, microchip' },
  { id: 'belleza', nombre: 'Belleza y bienestar', icono: '💅', desc: 'Manicure, barbería, masajes' },
  { id: 'auto', nombre: 'Automotriz', icono: '🚗', desc: 'Lavado móvil, aceite, batería' },
  { id: 'eventos', nombre: 'Eventos y clases', icono: '🎉', desc: 'Coffee break, clases particulares' },
  { id: 'reparaciones', nombre: 'Reparaciones del hogar', icono: '🔧', desc: 'Gasfitería, electricidad, cerrajería, pintura' },
  { id: 'armado', nombre: 'Armado e instalación', icono: '🪛', desc: 'Muebles, cortinas, repisas, TV, aire acondicionado' },
  { id: 'fletes', nombre: 'Fletes y mudanzas', icono: '🚚', desc: 'Traslados pequeños y mudanzas' },
  { id: 'veterinaria', nombre: 'Veterinaria a domicilio', icono: '🩺', desc: 'Consultas y urgencias veterinarias' },
];

const COMUNAS = ['Rancagua', 'Machalí', 'Graneros', 'Puente Alto', 'La Florida', 'Ñuñoa', 'Providencia', 'Las Condes'];

const PRESTADORES = [
  { id: 'p1', nombre: 'Brillo Hogar SpA', tipo: 'empresa', rut: '77.111.222-3', rating: 4.8, resenas: 126, desde: 2019,
    comunas: ['Rancagua', 'Machalí', 'Graneros'], color: '#1F4FD8',
    bio: 'Empresa de aseo residencial con técnicos propios capacitados. Insumos y equipos incluidos en cada servicio.',
    tecnicos: ['Jorge Muñoz', 'Daniela Soto', 'Luis Herrera'] },
  { id: 'p2', nombre: 'Valentina Paredes', tipo: 'independiente', rut: '19.876.543-2', rating: 4.9, resenas: 58, desde: 2021,
    comunas: ['Rancagua', 'Machalí'], color: '#C2410C',
    bio: 'Peluquera canina certificada. Atiendo a domicilio en furgón equipado con agua caliente y secado.' },
  { id: 'p3', nombre: 'AutoSpa Móvil Ltda.', tipo: 'empresa', rut: '77.333.444-5', rating: 4.7, resenas: 210, desde: 2018,
    comunas: ['Rancagua', 'Graneros', 'Puente Alto', 'La Florida'], color: '#0F766E',
    bio: 'Lavado y mantención de vehículos donde lo tengas estacionado. Usamos productos biodegradables.',
    tecnicos: ['Matías Rojas', 'Felipe Contreras'] },
  { id: 'p4', nombre: 'Camilo Fuentes', tipo: 'independiente', rut: '18.765.432-1', rating: 4.6, resenas: 37, desde: 2022,
    comunas: ['Puente Alto', 'La Florida', 'Ñuñoa'], color: '#7C3AED',
    bio: 'Barbero con 6 años de experiencia. Llevo todo lo necesario para atender en tu casa.' },
  { id: 'p5', nombre: 'Sanitiza Valle SpA', tipo: 'empresa', rut: '77.555.666-7', rating: 4.8, resenas: 89, desde: 2016,
    comunas: ['Rancagua', 'Machalí', 'Graneros', 'Providencia', 'Las Condes'], color: '#15803D',
    bio: 'Sanitización y control de plagas con certificado de aplicación y productos autorizados.',
    tecnicos: ['Rodrigo Vera', 'Pamela Núñez'] },
  { id: 'p6', nombre: 'Francisca Leiva', tipo: 'independiente', rut: '17.654.321-K', rating: 4.9, resenas: 74, desde: 2020,
    comunas: ['Ñuñoa', 'Providencia', 'Las Condes'], color: '#DB2777',
    bio: 'Manicurista y masoterapeuta. Camilla portátil y materiales esterilizados.' },
  { id: 'p7', nombre: 'VetMóvil Patitas SpA', tipo: 'empresa', rut: '77.777.888-9', rating: 4.9, resenas: 143, desde: 2017,
    comunas: ['Rancagua', 'Machalí', 'Puente Alto', 'La Florida', 'Ñuñoa'], color: '#0369A1',
    bio: 'Veterinarios a domicilio para vacunas, microchip y desparasitación. Entregamos certificado.',
    tecnicos: ['Dra. Ignacia Bravo', 'Dr. Martín Silva'] },
  { id: 'p8', nombre: 'Sabores del Valle Banquetería', tipo: 'empresa', rut: '77.999.000-1', rating: 4.7, resenas: 51, desde: 2015,
    comunas: ['Rancagua', 'Machalí', 'Graneros'], color: '#B45309',
    bio: 'Banquetería para reuniones y celebraciones. Incluye montaje, vajilla y retiro.',
    tecnicos: ['Equipo de montaje'] },
  { id: 'p9', nombre: 'Tomás Araya', tipo: 'independiente', rut: '20.123.456-7', rating: 4.8, resenas: 29, desde: 2023,
    comunas: ['Ñuñoa', 'Providencia', 'La Florida'], color: '#4338CA',
    bio: 'Profesor de matemáticas. Clases para enseñanza media y preparación de la PAES.' },
];

const SERVICIOS = [
  { id: 's1', prestadorId: 'p1', cat: 'aseo', nombre: 'Aseo residencial, bloque de 4 horas', precio: 32000, unidad: 'bloque_horas', duracionMin: 240,
    incluye: ['1 técnico con insumos y equipos', 'Cocina, baños y dormitorios', 'Aspirado y trapeado de pisos', 'Retiro de basura'] },
  { id: 's2', prestadorId: 'p1', cat: 'aseo', nombre: 'Aseo residencial, bloque de 8 horas', precio: 58000, unidad: 'bloque_horas', duracionMin: 480,
    incluye: ['2 técnicos con insumos y equipos', 'Limpieza profunda de cocina y baños', 'Interior de muebles y ventanas', 'Retiro de basura'] },
  { id: 's3', prestadorId: 'p1', cat: 'aseo', nombre: 'Lavado de sofá de 3 cuerpos', precio: 35000, unidad: 'unidad', duracionMin: 120,
    incluye: ['Aspirado previo', 'Lavado con inyección y extracción', 'Desmanchado', 'Secado rápido'] },
  { id: 's4', prestadorId: 'p5', cat: 'aseo', nombre: 'Sanitización de casa hasta 100 m²', precio: 45000, unidad: 'tamano', duracionMin: 120,
    incluye: ['Nebulización de todos los ambientes', 'Productos autorizados', 'Certificado de aplicación'] },
  { id: 's5', prestadorId: 'p1', cat: 'aseo', nombre: 'Limpieza de vidrios (hasta 10 ventanas)', precio: 25000, unidad: 'tamano', duracionMin: 120,
    incluye: ['Vidrios por ambos lados', 'Marcos y rieles', 'Hasta segundo piso con acceso seguro'] },
  { id: 's6', prestadorId: 'p2', cat: 'mascotas', nombre: 'Peluquería canina, raza pequeña', precio: 18000, unidad: 'tamano', duracionMin: 90,
    incluye: ['Baño con shampoo hipoalergénico', 'Corte de pelo y uñas', 'Limpieza de oídos', 'Perfume'] },
  { id: 's7', prestadorId: 'p2', cat: 'mascotas', nombre: 'Peluquería canina, raza mediana', precio: 24000, unidad: 'tamano', duracionMin: 120,
    incluye: ['Baño con shampoo hipoalergénico', 'Corte de pelo y uñas', 'Limpieza de oídos', 'Perfume'] },
  { id: 's8', prestadorId: 'p7', cat: 'mascotas', nombre: 'Vacuna antirrábica a domicilio', precio: 15000, unidad: 'unidad', duracionMin: 30,
    incluye: ['Revisión general', 'Vacuna', 'Certificado de vacunación'] },
  { id: 's9', prestadorId: 'p7', cat: 'mascotas', nombre: 'Microchip con registro', precio: 20000, unidad: 'unidad', duracionMin: 30,
    incluye: ['Implantación del microchip', 'Inscripción en el registro nacional', 'Certificado'] },
  { id: 's10', prestadorId: 'p6', cat: 'belleza', nombre: 'Manicure permanente', precio: 15000, unidad: 'servicio', duracionMin: 60,
    incluye: ['Limado y cutículas', 'Esmaltado permanente', 'Materiales esterilizados'] },
  { id: 's11', prestadorId: 'p6', cat: 'belleza', nombre: 'Masaje de relajación de 60 minutos', precio: 30000, unidad: 'servicio', duracionMin: 60,
    incluye: ['Camilla portátil', 'Aceites esenciales', 'Música ambiente'] },
  { id: 's12', prestadorId: 'p4', cat: 'belleza', nombre: 'Corte de pelo y barba a domicilio', precio: 14000, unidad: 'persona', duracionMin: 45,
    incluye: ['Lavado', 'Corte a máquina y tijera', 'Perfilado de barba'] },
  { id: 's13', prestadorId: 'p3', cat: 'auto', nombre: 'Lavado completo de auto sedán', precio: 22000, unidad: 'tamano', duracionMin: 90,
    incluye: ['Lavado exterior a mano', 'Aspirado interior', 'Limpieza de vidrios y tablero', 'Brillo de neumáticos'] },
  { id: 's14', prestadorId: 'p3', cat: 'auto', nombre: 'Lavado completo de SUV o camioneta', precio: 28000, unidad: 'tamano', duracionMin: 120,
    incluye: ['Lavado exterior a mano', 'Aspirado interior', 'Limpieza de vidrios y tablero', 'Brillo de neumáticos'] },
  { id: 's15', prestadorId: 'p3', cat: 'auto', nombre: 'Cambio de aceite y filtro (paquete cerrado)', precio: 49000, unidad: 'servicio', duracionMin: 60,
    incluye: ['Aceite sintético 5W-30', 'Filtro de aceite', 'Revisión de niveles', 'Retiro del aceite usado'] },
  { id: 's16', prestadorId: 'p8', cat: 'eventos', nombre: 'Coffee break para 20 personas', precio: 90000, unidad: 'servicio', duracionMin: 60,
    incluye: ['Café, té y jugos', 'Selección dulce y salada', 'Montaje y retiro', 'Vajilla'] },
  { id: 's17', prestadorId: 'p9', cat: 'eventos', nombre: 'Clase particular de matemáticas', precio: 15000, unidad: 'clase', duracionMin: 60,
    incluye: ['Clase presencial', 'Guía de ejercicios', 'Resumen por correo'] },
  { id: 's18', prestadorId: 'p7', cat: 'veterinaria', nombre: 'Consulta veterinaria de urgencia a domicilio', precio: 35000, unidad: 'servicio',
    duracionMin: 60, urgencia: true,
    incluye: ['Examen clínico completo', 'Primeros auxilios y tratamiento inicial', 'Receta e informe por escrito', 'Derivación a clínica si hace falta'] },
];

// Horarios de ejemplo de cada servicio: días de la semana (1 lunes … 7 domingo) y rangos de horas.
// Se publican para las próximas 4 semanas, más los días que ya tienen una reserva del mismo prestador.
const DISPONIBILIDAD_SEED = [
  ['s1', [1, 2, 3, 4, 5, 6], [['08:00', '18:00']]],
  ['s2', [1, 2, 3, 4, 5, 6], [['08:00', '18:00']]],
  ['s3', [1, 2, 3, 4, 5], [['09:00', '13:00'], ['15:00', '19:00']]],
  ['s4', [1, 3, 5], [['09:00', '17:00']]],
  ['s5', [2, 4, 6], [['09:00', '13:00']]],
  ['s6', [2, 3, 4, 5, 6], [['10:00', '13:00'], ['15:00', '18:00']]],
  ['s7', [2, 3, 4, 5, 6], [['10:00', '13:00'], ['15:00', '18:00']]],
  ['s8', [1, 2, 3, 4, 5, 6], [['09:00', '14:00']]],
  ['s9', [1, 2, 3, 4, 5, 6], [['09:00', '14:00']]],
  ['s10', [1, 2, 3, 4, 5], [['11:00', '19:00']]],
  ['s11', [1, 2, 3, 4, 5], [['11:00', '19:00']]],
  ['s12', [2, 3, 4, 5, 6, 7], [['10:00', '14:00'], ['16:00', '20:00']]],
  ['s13', [1, 2, 3, 4, 5, 6], [['08:00', '13:00'], ['15:00', '19:00']]],
  ['s14', [1, 2, 3, 4, 5, 6], [['08:00', '13:00'], ['15:00', '19:00']]],
  ['s15', [1, 2, 3, 4, 5], [['09:00', '13:00']]],
  ['s16', [4, 5, 6], [['08:00', '12:00'], ['15:00', '19:00']]],
  ['s17', [1, 2, 3, 4, 5], [['16:00', '21:00']]],
  ['s18', [1, 2, 3, 4, 5, 6, 7], [['08:00', '22:00']]],
];
const DIAS_DISPONIBILIDAD_SEED = 28;

const RESENAS_SEED = [
  { prestadorId: 'p1', autor: 'Paula M.', puntaje: 5, comentario: 'Llegaron puntuales y dejaron todo impecable.', fecha: momentoHace(12) },
  { prestadorId: 'p1', autor: 'Ricardo T.', puntaje: 4, comentario: 'Muy buen trabajo, solo faltó el horno.', fecha: momentoHace(30) },
  { prestadorId: 'p2', autor: 'Josefa A.', puntaje: 5, comentario: 'Mi perrita quedó feliz y muy linda.', fecha: momentoHace(8) },
  { prestadorId: 'p3', autor: 'Camila R.', puntaje: 5, comentario: 'El auto quedó como nuevo y sin moverme de la casa.', fecha: momentoHace(20) },
  { prestadorId: 'p3', autor: 'Hernán V.', puntaje: 4, comentario: 'Buen lavado, se demoraron un poco más de lo indicado.', fecha: momentoHace(45) },
  { prestadorId: 'p4', autor: 'Diego P.', puntaje: 5, comentario: 'Excelente corte, muy profesional.', fecha: momentoHace(5) },
  { prestadorId: 'p5', autor: 'Lorena S.', puntaje: 5, comentario: 'Rápidos y me entregaron el certificado al tiro.', fecha: momentoHace(16) },
  { prestadorId: 'p6', autor: 'Antonia G.', puntaje: 5, comentario: 'El mejor masaje que me han hecho.', fecha: momentoHace(9) },
  { prestadorId: 'p7', autor: 'Sergio L.', puntaje: 5, comentario: 'Muy cariñosos con mi gato, cero estrés.', fecha: momentoHace(3) },
  { prestadorId: 'p8', autor: 'Empresa Andes', puntaje: 4, comentario: 'Todo rico y bien presentado.', fecha: momentoHace(25) },
  { prestadorId: 'p9', autor: 'Mónica F.', puntaje: 5, comentario: 'Mi hijo subió harto sus notas.', fecha: momentoHace(14) },
];

const CLIENTE_ACTUAL = { id: 'c1', nombre: 'Camila Rojas' };
const PRESTADOR_ACTUAL = 'p1';

// Centro aproximado de las comunas de ejemplo (el mismo de CENTROS en js/mapa.js).
const CENTRO_EJEMPLO = {
  'Rancagua': [-34.1708, -70.7444], 'Machalí': [-34.1806, -70.6514], 'Graneros': [-34.0647, -70.7264],
  'Puente Alto': [-33.6117, -70.5758], 'La Florida': [-33.5227, -70.5986], 'Ñuñoa': [-33.4569, -70.5975],
  'Providencia': [-33.4314, -70.6093], 'Las Condes': [-33.4089, -70.5675],
};
// Punto de partida de ejemplo: Brillo Hogar sale de su bodega en Rancagua (las demás empresas no marcaron el suyo).
function puntosPartidaSeed() {
  return { p1: { lat: -34.158034, lng: -70.732015, referencia: 'Bodega de ejemplo en Rancagua', rendimientoKmL: 9 } };
}

function reservasSeed() {
  return [
    { id: 'R-1001', clienteId: 'c1', clienteNombre: 'Camila Rojas', servicioId: 's13', prestadorId: 'p3', tecnico: 'Matías Rojas',
      comuna: 'Rancagua', direccion: 'Av. Ejemplo 123', lat: -34.168012, lng: -70.741035, fecha: diasDesdeHoy(-20), hora: '11:00', monto: 22000, metodo: 'Tarjeta de débito',
      estado: 'Cerrado', codigo: '4821', calificado: true, garantiaVence: diasDesdeHoy(-13),
      historial: [
        { estado: 'Pagado', fecha: momentoHace(22) }, { estado: 'Aceptado', fecha: momentoHace(22, 12) },
        { estado: 'En curso', fecha: momentoHace(20, 11) }, { estado: 'Confirmado', fecha: momentoHace(20, 13) },
        { estado: 'Garantía vigente', fecha: momentoHace(20, 13) }, { estado: 'Cerrado', fecha: momentoHace(13), nota: 'Retención liberada al prestador.' }],
      mensajes: [{ autor: 'prestador', texto: '¡Hola Camila! Llegamos a las 11:00 en punto.', fecha: momentoHace(21) }] },
    { id: 'R-1002', clienteId: 'c1', clienteNombre: 'Camila Rojas', servicioId: 's1', prestadorId: 'p1', tecnico: 'Daniela Soto',
      comuna: 'Machalí', direccion: 'Pasaje Los Aromos 45', lat: -34.179204, lng: -70.649118, fecha: diasDesdeHoy(-3), hora: '09:00', monto: 32000, metodo: 'Tarjeta de crédito',
      estado: 'Garantía vigente', codigo: '7390', calificado: false, garantiaVence: diasDesdeHoy(4),
      historial: [
        { estado: 'Pagado', fecha: momentoHace(5) }, { estado: 'Aceptado', fecha: momentoHace(5, 15) },
        { estado: 'En curso', fecha: momentoHace(3, 9) }, { estado: 'Confirmado', fecha: momentoHace(3, 13) },
        { estado: 'Garantía vigente', fecha: momentoHace(3, 13) }],
      mensajes: [
        { autor: 'cliente', texto: '¿Necesitan que tenga algún producto en la casa?', fecha: momentoHace(5, 16) },
        { autor: 'prestador', texto: 'No, llevamos todo. Daniela llegará a las 9:00.', fecha: momentoHace(5, 17) }] },
    { id: 'R-1003', clienteId: 'c2', clienteNombre: 'Pedro Díaz', servicioId: 's2', prestadorId: 'p1', tecnico: null,
      comuna: 'Rancagua', direccion: 'Calle Ficticia 890, depto 31', lat: -34.174488, lng: -70.753026, fecha: diasDesdeHoy(2), hora: '10:00', monto: 58000, metodo: 'Dinero en cuenta',
      estado: 'Pagado', codigo: '2654', calificado: false,
      historial: [{ estado: 'Pagado', fecha: momentoHace(0, 8) }],
      mensajes: [{ autor: 'cliente', texto: 'Hola, el departamento tiene 3 dormitorios y 2 baños.', fecha: momentoHace(0, 8) }] },
    { id: 'R-1004', clienteId: 'c3', clienteNombre: 'Andrea Vidal', servicioId: 's3', prestadorId: 'p1', tecnico: 'Jorge Muñoz',
      comuna: 'Graneros', direccion: 'Villa Demo, casa 12', lat: -34.066031, lng: -70.729044, fecha: diasDesdeHoy(1), hora: '15:00', monto: 35000, metodo: 'Tarjeta de crédito',
      estado: 'Aceptado', codigo: '9017', calificado: false,
      historial: [{ estado: 'Pagado', fecha: momentoHace(1) }, { estado: 'Aceptado', fecha: momentoHace(1, 11) }],
      mensajes: [
        { autor: 'cliente', texto: 'Mejor escríbeme al [dato de contacto oculto]', fecha: momentoHace(1, 12), marcado: true },
        { autor: 'sistema', texto: 'Por tu seguridad, no se comparten datos de contacto antes del primer servicio. Los pagos fuera de Walvo no tienen garantía.', fecha: momentoHace(1, 12) }] },
    { id: 'R-1005', clienteId: 'c4', clienteNombre: 'Marcela Pinto', servicioId: 's11', prestadorId: 'p6', tecnico: 'Francisca Leiva',
      comuna: 'Ñuñoa', direccion: 'Av. Demo 1500', lat: -33.456102, lng: -70.600417, fecha: diasDesdeHoy(-4), hora: '18:00', monto: 30000, metodo: 'Tarjeta de crédito',
      estado: 'En disputa', codigo: '5530', calificado: false, garantiaVence: diasDesdeHoy(3),
      reclamo: { motivo: 'belleza_incompleto', texto: 'El masaje duró 35 minutos en vez de 60.', fecha: momentoHace(3) },
      historial: [
        { estado: 'Pagado', fecha: momentoHace(6) }, { estado: 'Aceptado', fecha: momentoHace(6, 12) },
        { estado: 'En curso', fecha: momentoHace(4, 18) }, { estado: 'Confirmado', fecha: momentoHace(4, 19) },
        { estado: 'Garantía vigente', fecha: momentoHace(4, 19) }, { estado: 'En disputa', fecha: momentoHace(3), nota: 'Reclamo de garantía del cliente.' }],
      mensajes: [] },
    // Reservas ya aceptadas que ocupan horas del calendario. Valentina Paredes queda con un día completo.
    ...[
      ['R-1006', 'c2', 'Pedro Díaz', 's6', 'p2', 'Valentina Paredes', 'Rancagua', 3, '10:00', 18000],
      ['R-1007', 'c3', 'Andrea Vidal', 's6', 'p2', 'Valentina Paredes', 'Machalí', 3, '11:30', 18000],
      ['R-1008', 'c4', 'Marcela Pinto', 's7', 'p2', 'Valentina Paredes', 'Rancagua', 3, '15:00', 24000],
      ['R-1009', 'c4', 'Marcela Pinto', 's11', 'p6', 'Francisca Leiva', 'Ñuñoa', 1, '11:00', 30000],
      ['R-1010', 'c2', 'Pedro Díaz', 's13', 'p3', 'Matías Rojas', 'Rancagua', 2, '09:00', 22000],
      ['R-1011', 'c3', 'Andrea Vidal', 's13', 'p3', 'Felipe Contreras', 'Graneros', 2, '11:00', 22000],
      ['R-1012', 'c2', 'Pedro Díaz', 's17', 'p9', 'Tomás Araya', 'Ñuñoa', 4, '17:00', 15000],
    ].map(([id, clienteId, clienteNombre, servicioId, prestadorId, tecnico, comuna, dia, hora, monto], i) => ({
      id, clienteId, clienteNombre, servicioId, prestadorId, tecnico, comuna, direccion: 'Dirección de ejemplo ' + (i + 1),
      // Punto de ejemplo cerca del centro de la comuna, para que el mapa tenga algo que mostrar.
      lat: Math.round((CENTRO_EJEMPLO[comuna][0] + 0.004 * ((i % 3) - 1)) * 1e6) / 1e6,
      lng: Math.round((CENTRO_EJEMPLO[comuna][1] + 0.005 * ((i % 2) ? 1 : -1)) * 1e6) / 1e6,
      fecha: diasDesdeHoy(dia), hora, monto, metodo: 'Tarjeta de crédito', estado: 'Aceptado',
      codigo: String(3100 + i * 137), calificado: false,
      historial: [{ estado: 'Pagado', fecha: momentoHace(1, 9 + i) }, { estado: 'Aceptado', fecha: momentoHace(1, 10 + i), nota: `Técnico asignado: ${tecnico}.` }],
      mensajes: [] })),
  ];
}

function postulacionesSeed() {
  return [
    { id: 'PO-1', tipo: 'empresa', nombre: 'Lavados Express SpA', rut: '77.246.810-2', categorias: ['auto'], comunas: ['Rancagua', 'Machalí'],
      servicioDetalle: 'Lavado exterior e interior de autos y camionetas en el domicilio del cliente, con aspirado y encerado.',
      descripcion: 'Lavado de autos a domicilio, 4 técnicos.', documentos: ['Cédula del representante', 'Selfie', 'Antecedentes', 'RUT de la empresa', 'Inicio de actividades'],
      fecha: momentoHace(1), estado: 'Pendiente' },
    { id: 'PO-2', tipo: 'independiente', nombre: 'Rocío Castillo', rut: '19.135.792-4', categorias: ['belleza'], comunas: ['Providencia', 'Las Condes'],
      servicioDetalle: 'Maquillaje social y de novias, y peinados para matrimonios y eventos.',
      descripcion: 'Maquillaje y peinado para eventos.', documentos: ['Cédula (ambos lados)', 'Selfie', 'Antecedentes'],
      fecha: momentoHace(2), estado: 'Pendiente' },
  ];
}

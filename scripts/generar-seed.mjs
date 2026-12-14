// Genera supabase/seed.sql a partir de los datos ficticios de js/data.js, para que el prototipo
// muestre lo mismo con Supabase que sin él. Uso: node scripts/generar-seed.mjs
// Las fechas quedan relativas al momento en que se carga el seed (now(), current_date).

import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const raiz = new URL('..', import.meta.url);
const REGLAS = createRequire(import.meta.url)('../js/reglas.js');
const G = REGLAS.DIAS_GARANTIA;   // días de garantía
let codigo = readFileSync(new URL('js/data.js', raiz), 'utf8');

// Las fechas de data.js se calculan con "hoy". Aquí se reemplazan por marcas que se traducen a SQL.
codigo = codigo.replace(/function diasDesdeHoy[\s\S]*?\n}\nfunction momentoHace[\s\S]*?\n}\n/, '');
const D = vm.runInNewContext(`
  function diasDesdeHoy(n) { return { dia: n }; }
  function momentoHace(dias, hora = 10) { return { hace: dias, hora }; }
  ${codigo}
  ({ CATEGORIAS, COMUNAS, PRESTADORES, SERVICIOS, RESENAS_SEED, DISPONIBILIDAD_SEED, DIAS_DISPONIBILIDAD_SEED, reservasSeed, postulacionesSeed, puntosPartidaSeed });
`);

const uuid = clave => {
  const h = createHash('sha1').update('walvo:' + clave).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`;
const momento = m => m.hace === 0
  ? `least(((current_date + time '${String(m.hora).padStart(2, '0')}:00') at time zone 'America/Santiago'), now() - interval '10 minutes')`
  : `((current_date - ${m.hace} + time '${String(m.hora).padStart(2, '0')}:00') at time zone 'America/Santiago')`;
const inicio = (dia, hora) => `((current_date + ${dia.dia} + time '${hora}') at time zone 'America/Santiago')`;
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
const ESTADO = { 'Pagado': 'pagado', 'Aceptado': 'aceptado', 'En curso': 'en_curso', 'Confirmado': 'confirmado',
  'Garantía vigente': 'garantia_vigente', 'Cerrado': 'cerrado', 'Rechazado': 'rechazado', 'Vencido': 'vencido',
  'Cancelado': 'cancelado', 'En disputa': 'en_disputa', 'Reembolsado': 'reembolsado' };

// Códigos CUT de las comunas del prototipo.
const CUT = { 'Rancagua': [6101, "Libertador General Bernardo O'Higgins"], 'Graneros': [6106, "Libertador General Bernardo O'Higgins"],
  'Machalí': [6108, "Libertador General Bernardo O'Higgins"], 'La Florida': [13110, 'Metropolitana de Santiago'],
  'Las Condes': [13114, 'Metropolitana de Santiago'], 'Ñuñoa': [13120, 'Metropolitana de Santiago'],
  'Providencia': [13123, 'Metropolitana de Santiago'], 'Puente Alto': [13201, 'Metropolitana de Santiago'] };

// Cuentas de demostración. Los administradores de empresa no aparecen en data.js; se inventan aquí.
const ADMIN_EMPRESA = { p1: 'Carolina Vidal', p3: 'Ignacio Torres', p5: 'Patricia Reyes', p7: 'Andrés Bravo', p8: 'Rosa Medina' };
const cuentas = new Map();   // clave → { id, nombre, correo }
const cuenta = (clave, nombre, correo) => {
  if (!cuentas.has(clave)) cuentas.set(clave, { id: uuid('usuario:' + clave), nombre, correo: correo || slug(nombre) + '@walvo.test' });
  return cuentas.get(clave);
};
cuenta('admin', 'Equipo Walvo', 'admin@walvo.test');
cuenta('c1', 'Camila Rojas', 'cliente@walvo.test');
const usuarioPrestador = {};   // prestador → usuario que lo administra y escribe en el chat
for (const p of D.PRESTADORES) {
  if (p.tipo === 'independiente') usuarioPrestador[p.id] = cuenta(p.id, p.nombre);
  else {
    usuarioPrestador[p.id] = cuenta(p.id + ':admin', ADMIN_EMPRESA[p.id], p.id === 'p1' ? 'empresa@walvo.test' : null);
    p.tecnicos.forEach(t => cuenta(p.id + ':' + t, t));
  }
}
const tecnicoId = (pid, nombre) => {
  const p = D.PRESTADORES.find(x => x.id === pid);
  return p.tipo === 'independiente' ? usuarioPrestador[pid].id : cuenta(pid + ':' + nombre, nombre).id;
};

const out = [];
const sql = s => out.push(s);

sql(`-- Datos de ejemplo de Walvo para Supabase. Generado por scripts/generar-seed.mjs desde js/data.js: no lo edites a mano.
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
__CUENTAS__
    ) as u (id, nombre, correo);

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text,
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
    from auth.users u where u.email like '%@walvo.test';
end $$;

-- Las filas de usuarios las crea el trigger al_crear_cuenta. El equipo de Walvo es administrador:
update usuarios set es_admin = true where correo = 'admin@walvo.test';
`);

sql(`insert into comunas (id, nombre, region) values\n${D.COMUNAS.map(c => `  (${CUT[c][0]}, ${q(c)}, ${q(CUT[c][1])})`).join(',\n')};\n`);
sql(`insert into categorias (nombre, slug, descripcion, permite_urgencia) values\n${D.CATEGORIAS.map(c => `  (${q(c.nombre)}, ${q(c.id)}, ${q(c.desc)}, ${REGLAS.URGENCIA.categorias.includes(c.id)})`).join(',\n')};\n`);

const cat = id => `(select id from categorias where slug = ${q(id)})`;

// Motivos del reclamo de garantía (js/reglas.js). La migración 20261213190000 ya los carga si las
// categorías existían; aquí se cargan para las bases que reciben las categorías con este seed.
sql(`insert into motivos_garantia (codigo, categoria_id, orden, texto) values\n${Object.entries(REGLAS.MOTIVOS_GARANTIA)
  .flatMap(([c, ms]) => ms.map((m, i) => `  (${q(m.codigo)}, ${cat(c)}, ${i + 1}, ${q(m.texto)})`)).join(',\n')}\non conflict (codigo) do nothing;\n`);
const pid = id => uuid('prestador:' + id);
const sid = id => uuid('servicio:' + id);

sql('-- Prestadores verificados');
sql(`insert into prestadores (id, tipo, rut, nombre_visible, descripcion, estado_verificacion, creado_en) values\n${D.PRESTADORES.map(p =>
  `  (${q(pid(p.id))}, ${q(p.tipo)}, ${q(p.rut)}, ${q(p.nombre)}, ${q(p.bio)}, 'aprobado', make_timestamptz(${p.desde}, 3, 1, 10, 0, 0, 'America/Santiago'))`).join(',\n')};\n`);
const indep = D.PRESTADORES.filter(p => p.tipo === 'independiente');
const emps = D.PRESTADORES.filter(p => p.tipo === 'empresa');
sql(`insert into independientes (prestador_id, usuario_id) values\n${indep.map(p => `  (${q(pid(p.id))}, ${q(usuarioPrestador[p.id].id)})`).join(',\n')};\n`);
sql(`insert into empresas (prestador_id, razon_social, representante) values\n${emps.map(p => `  (${q(pid(p.id))}, ${q(p.nombre)}, ${q(ADMIN_EMPRESA[p.id])})`).join(',\n')};\n`);
sql(`insert into empresa_miembros (empresa_id, usuario_id, rol) values\n${emps.flatMap(p => [
  `  (${q(pid(p.id))}, ${q(usuarioPrestador[p.id].id)}, 'administrador')`,
  ...p.tecnicos.map(t => `  (${q(pid(p.id))}, ${q(tecnicoId(p.id, t))}, 'tecnico')`)]).join(',\n')};\n`);
sql(`insert into cobertura (comuna_id, prestador_id) values\n${D.PRESTADORES.flatMap(p => p.comunas.map(c => `  (${CUT[c][0]}, ${q(pid(p.id))})`)).join(',\n')};\n`);
const catsDe = p => [...new Set(D.SERVICIOS.filter(s => s.prestadorId === p).map(s => s.cat))];
sql(`insert into prestador_categorias (prestador_id, categoria_id)\nselect p, c from (values\n${D.PRESTADORES.flatMap(p => catsDe(p.id).map(c => `  (${q(pid(p.id))}::uuid, ${cat(c)})`)).join(',\n')}\n) as v (p, c);\n`);

sql('-- Catálogo');
sql(`insert into servicios (id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, urgencia) values\n${D.SERVICIOS.map(s =>
  `  (${q(sid(s.id))}, ${q(pid(s.prestadorId))}, ${cat(s.cat)}, ${q(s.nombre)}, ${q(s.incluye.join('\n'))}, ${s.precio}, ${q(s.unidad)}, ${s.duracionMin}, ${!!s.urgencia})`).join(',\n')};\n`);

// Solicitudes: las del prototipo y, por cada reseña, el servicio cerrado que la respalda.
const solicitudes = D.reservasSeed().map(r => ({ ...r, uid: uuid('solicitud:' + r.id) }));
for (const [i, rs] of D.RESENAS_SEED.entries()) {
  const ligada = solicitudes.find(r => r.calificado && r.prestadorId === rs.prestadorId && r.clienteNombre.startsWith(rs.autor.split(' ')[0]));
  if (ligada) { ligada.resena = rs; continue; }
  const s = D.SERVICIOS.find(x => x.prestadorId === rs.prestadorId);
  const p = D.PRESTADORES.find(x => x.id === rs.prestadorId);
  const dia = rs.fecha.hace + 1;
  solicitudes.push({
    id: 'resena-' + i, uid: uuid('solicitud:resena-' + i), clienteId: 'autor:' + rs.autor, clienteNombre: rs.autor, servicioId: s.id,
    prestadorId: p.id, tecnico: p.tecnicos ? p.tecnicos[0] : p.nombre, comuna: p.comunas[0], direccion: 'Dirección de ejemplo',
    fecha: { dia: -dia }, hora: '10:00', monto: s.precio, metodo: 'Tarjeta de crédito', estado: 'Cerrado',
    codigo: String(1000 + ((i * 7919) % 9000)), calificado: true, resena: rs,
    historial: [{ estado: 'Pagado', fecha: { hace: dia + 2, hora: 9 } }, { estado: 'Aceptado', fecha: { hace: dia + 2, hora: 11 } },
      { estado: 'En curso', fecha: { hace: dia, hora: 10 } }, { estado: 'Confirmado', fecha: { hace: dia, hora: 12 } },
      { estado: 'Garantía vigente', fecha: { hace: dia, hora: 12 } },
      ...(dia > G ? [{ estado: 'Cerrado', fecha: { hace: dia - G, hora: 12 }, nota: 'Sin reclamos: la garantía retenida se pagó al prestador.' }] : [])],
    mensajes: [],
  });
  if (dia <= G) solicitudes.at(-1).estado = 'Garantía vigente';
}
const clienteDe = r => r.clienteId === 'c1' ? cuentas.get('c1') : cuenta(r.clienteId, r.clienteNombre);
solicitudes.forEach(clienteDe);

const pagoEstado = r => ({ 'Rechazado': 'reembolsado', 'Cancelado': 'reembolsado', 'Vencido': 'reembolsado', 'Reembolsado': 'reembolsado' }[r.estado] || 'aprobado');
const confirmado = r => r.historial.some(h => h.estado === 'Confirmado');
const momentoDe = h => momento(h.fecha);

sql(`-- Solicitudes. El historial se carga tal cual, así que el trigger que lo escribe se pausa mientras tanto.
alter table solicitudes disable trigger solicitudes_evento;
alter table mensajes disable trigger mensajes_tocar;
`);
sql(`insert into solicitudes (id, cliente_id, servicio_id, tecnico_id, comuna_id, direccion, latitud, longitud, inicio_programado, estado,
                         codigo_conf_hash, acepta_antes_de, creado_en) values\n${solicitudes.map(r =>
  `  (${q(r.uid)}, ${q(clienteDe(r).id)}, ${q(sid(r.servicioId))}, ${r.tecnico ? q(tecnicoId(r.prestadorId, r.tecnico)) : 'null'}, ${CUT[r.comuna][0]}, ${q(r.direccion)}, ${r.lat ?? 'null'}, ${r.lng ?? 'null'}, ${inicio(r.fecha, r.hora)}, ${q(ESTADO[r.estado])},
   extensions.crypt(${q(r.codigo)}, extensions.gen_salt('bf')), ${momentoDe(r.historial[0])} + interval '24 hours', ${momentoDe(r.historial[0])})`).join(',\n')};\n`);
sql(`insert into codigos_confirmacion (solicitud_id, codigo) values\n${solicitudes.map(r => `  (${q(r.uid)}, ${q(r.codigo)})`).join(',\n')};\n`);
sql(`insert into solicitud_eventos (solicitud_id, de_estado, a_estado, actor_id, nota, creado_en) values\n${solicitudes.flatMap(r =>
  r.historial.map((h, i) => `  (${q(r.uid)}, ${i ? q(ESTADO[r.historial[i - 1].estado]) : 'null'}, ${q(ESTADO[h.estado])}, null, ${q(h.nota ?? (i === 0 ? 'Pago guardado en custodia.' : null))}, ${momentoDe(h)})`)).join(',\n')};\n`);
sql(`insert into pagos (solicitud_id, proveedor, pasarela_pago_id, medio, monto_clp, comision_clp, retencion_clp, estado, pagado_en) values\n${solicitudes.map(r =>
  `  (${q(r.uid)}, 'simulado', ${q('sim-' + r.id)}, ${q(r.metodo)}, ${r.monto}, ${Math.round(r.monto * 0.12)}, ${Math.round(r.monto * 0.15)}, ${q(pagoEstado(r))}, ${momentoDe(r.historial[0])})`).join(',\n')};\n`);
const conGarantia = solicitudes.filter(confirmado);
const garEstado = r => r.estado === 'En disputa' ? 'reclamada' : r.estado === 'Cerrado' ? 'liberada' : 'vigente';
sql(`insert into garantias (solicitud_id, vence_en, monto_retenido, estado) values\n${conGarantia.map(r => {
  const conf = r.historial.find(h => h.estado === 'Confirmado');
  return `  (${q(r.uid)}, ${momentoDe(conf)} + interval '${G} days', ${Math.round(r.monto * 0.15)}, ${q(garEstado(r))})`;
}).join(',\n')};\n`);
sql(`insert into liquidaciones (solicitud_id, prestador_id, tipo, monto_clp, estado, programada_para) values\n${conGarantia.flatMap(r => {
  const conf = r.historial.find(h => h.estado === 'Confirmado');
  const filas = [`  (${q(r.uid)}, ${q(pid(r.prestadorId))}, 'servicio', ${r.monto - Math.round(r.monto * 0.12) - Math.round(r.monto * 0.15)}, 'pagada', (${momentoDe(conf)})::date + 1)`];
  if (r.estado === 'Cerrado') filas.push(`  (${q(r.uid)}, ${q(pid(r.prestadorId))}, 'garantia', ${Math.round(r.monto * 0.15)}, 'pagada', (${momentoDe(conf)})::date + ${G + 1})`);
  return filas;
}).join(',\n')};\n`);
const puntos = Object.entries(D.puntosPartidaSeed());
sql(`-- Punto de partida de ejemplo (para la distancia y el costo del viaje que ve el prestador).
insert into prestador_ubicaciones (prestador_id, latitud, longitud, referencia, rendimiento_km_l) values\n${puntos.map(([p, b]) =>
  `  (${q(pid(p))}, ${b.lat}, ${b.lng}, ${q(b.referencia)}, ${b.rendimientoKmL ?? 'null'})`).join(',\n')};\n`);
const mensajes = solicitudes.flatMap(r => r.mensajes.filter(m => m.autor !== 'sistema').map(m => ({ r, m })));
sql(`insert into mensajes (solicitud_id, emisor_id, texto, contiene_contacto, creado_en) values\n${mensajes.map(({ r, m }) =>
  `  (${q(r.uid)}, ${q(m.autor === 'cliente' ? clienteDe(r).id : usuarioPrestador[r.prestadorId].id)}, ${q(m.texto)}, ${m.marcado ? 'true' : 'false'}, ${momento(m.fecha)})`).join(',\n')};\n`);
const reclamos = solicitudes.filter(r => r.reclamo);
sql(`insert into reportes (solicitud_id, autor_id, tipo, motivo, motivo_garantia, creado_en) values\n${reclamos.map(r =>
  `  (${q(r.uid)}, ${q(clienteDe(r).id)}, 'reclamo_garantia', ${q(r.reclamo.texto)}, ${q(r.reclamo.motivo)}, ${momento(r.reclamo.fecha)})`).join(',\n')};\n`);
// Horarios de atención de los próximos días, según el día de la semana de cada servicio. Un día en que el
// prestador ya tiene una reserva activa también se abre, para que esa hora se vea ocupada en el calendario.
sql(`-- Horarios disponibles de ejemplo (las mismas reglas que js/data.js usa sin Supabase).
insert into servicio_horarios (servicio_id, fecha, desde, hasta)
select v.servicio, d.fecha, (r.x ->> 0)::time, (r.x ->> 1)::time
from (values\n${D.DISPONIBILIDAD_SEED.map(([s, dias, rangos]) => `  (${q(sid(s))}::uuid, array[${dias.join(', ')}], ${q(JSON.stringify(rangos))}::jsonb)`).join(',\n')}
) as v (servicio, dias, rangos)
join servicios sv on sv.id = v.servicio
cross join generate_series(0, ${D.DIAS_DISPONIBILIDAD_SEED - 1}) as g (n)
cross join lateral (select (now() at time zone 'America/Santiago')::date + g.n as fecha) as d
cross join lateral jsonb_array_elements(v.rangos) as r (x)
where extract(isodow from d.fecha)::int = any (v.dias)
   or exists (select 1 from solicitudes so join servicios s2 on s2.id = so.servicio_id
              where s2.prestador_id = sv.prestador_id and so.estado in ('pagado', 'aceptado', 'en_curso')
                and (so.inicio_programado at time zone 'America/Santiago')::date = d.fecha)
on conflict do nothing;
`);
sql(`update solicitudes s set ultimo_mensaje_en = m.ultimo from (select solicitud_id, max(creado_en) as ultimo from mensajes group by 1) m where m.solicitud_id = s.id;
alter table solicitudes enable trigger solicitudes_evento;
alter table mensajes enable trigger mensajes_tocar;
`);

sql('-- Reseñas: el trigger recalcula la calificación de cada prestador');
sql(`insert into resenas (solicitud_id, autor_id, puntaje, comentario, creado_en) values\n${solicitudes.filter(r => r.resena).map(r =>
  `  (${q(r.uid)}, ${q(clienteDe(r).id)}, ${r.resena.puntaje}, ${q(r.resena.comentario)}, ${momento(r.resena.fecha)})`).join(',\n')};\n`);

sql('-- Postulaciones por revisar (los archivos de ejemplo no existen en Storage)');
const posts = D.postulacionesSeed();
posts.forEach(po => cuenta('postulante:' + po.id, po.tipo === 'empresa' ? 'Contacto ' + po.nombre : po.nombre));
sql(`insert into prestadores (id, tipo, rut, nombre_visible, descripcion, estado_verificacion, creado_en) values\n${posts.map(po =>
  `  (${q(pid(po.id))}, ${q(po.tipo)}, ${q(po.rut)}, ${q(po.nombre)}, ${q(po.descripcion)}, 'pendiente', ${momento(po.fecha)})`).join(',\n')};\n`);
const pIndep = posts.filter(p => p.tipo === 'independiente'), pEmp = posts.filter(p => p.tipo === 'empresa');
if (pIndep.length) sql(`insert into independientes (prestador_id, usuario_id) values\n${pIndep.map(po => `  (${q(pid(po.id))}, ${q(cuentas.get('postulante:' + po.id).id)})`).join(',\n')};\n`);
if (pEmp.length) {
  sql(`insert into empresas (prestador_id, razon_social) values\n${pEmp.map(po => `  (${q(pid(po.id))}, ${q(po.nombre)})`).join(',\n')};\n`);
  sql(`insert into empresa_miembros (empresa_id, usuario_id, rol) values\n${pEmp.map(po => `  (${q(pid(po.id))}, ${q(cuentas.get('postulante:' + po.id).id)}, 'administrador')`).join(',\n')};\n`);
}
sql(`insert into cobertura (comuna_id, prestador_id) values\n${posts.flatMap(po => po.comunas.map(c => `  (${CUT[c][0]}, ${q(pid(po.id))})`)).join(',\n')};\n`);
sql(`insert into prestador_categorias (prestador_id, categoria_id)\nselect p, c from (values\n${posts.flatMap(po => po.categorias.map(c => `  (${q(pid(po.id))}::uuid, ${cat(c)})`)).join(',\n')}\n) as v (p, c);\n`);
sql(`insert into documentos (prestador_id, tipo, archivo_path, subido_en) values\n${posts.flatMap(po => po.documentos.map(d =>
  `  (${q(pid(po.id))}, ${q(slug(d).split('.')[0])}, ${q(`${pid(po.id)}/ejemplo-${slug(d)}.pdf`)}, ${momento(po.fecha)})`)).join(',\n')};\n`);

// El bloque de auth.users se arma al final, cuando ya existen todas las cuentas.
const iUsers = out.findIndex(t => t.includes('__CUENTAS__'));
out[iUsers] = out[iUsers].replace('__CUENTAS__', [...cuentas.values()].map(c => `      (${q(c.id)}::uuid, ${q(c.nombre)}, ${q(c.correo)})`).join(',\n'));

// Saldo de ejemplo (igual que saldoSeed() en js/datos.js): Camila recargó $30.000 por transferencia hace 3 días.
sql(`-- Saldo en Walvo de ejemplo
insert into recargas (id, usuario_id, medio, monto_clp, estado, referencia, creado_en, resuelta_en) values
  (${q(uuid('recarga:RC-1'))}, ${q(cuentas.get('c1').id)}, 'transferencia', 30000, 'aprobada', ${q(cuentas.get('c1').nombre)}, ${momento({ hace: 3, hora: 10 })}, ${momento({ hace: 3, hora: 10 })});
insert into movimientos_saldo (usuario_id, tipo, monto_clp, saldo_despues, recarga_id, nota, creado_en) values
  (${q(cuentas.get('c1').id)}, 'recarga', 30000, 30000, ${q(uuid('recarga:RC-1'))}, 'Recarga por transferencia', ${momento({ hace: 3, hora: 10 })});
`);

sql('refresh materialized view catalogo_busqueda;');

writeFileSync(new URL('supabase/seed.sql', raiz), out.join('\n'));
console.log(`seed.sql: ${cuentas.size} cuentas, ${D.PRESTADORES.length + posts.length} prestadores, ${D.SERVICIOS.length} servicios, ${solicitudes.length} solicitudes`);

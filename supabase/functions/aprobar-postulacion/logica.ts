// Aprueba una postulación de prestador. Solo un administrador de Walvo (se comprueba con su sesión).
//  1. Busca la cuenta del correo postulado. Si no existe, la crea sin clave.
//  2. aprobar_postulacion() crea el prestador ya aprobado, con sus categorías y comunas.
//  3. Si la cuenta nunca ha entrado, genera un enlace para que el prestador cree su propia clave y entre como
//     prestador. Nadie más conoce ni envía su clave.
//  4. Si hay correo configurado, se lo manda. Si no se pudo enviar, le devuelve el enlace al administrador
//     para que se lo haga llegar él.
// Con { nuevoEnlace: true } genera otro enlace para una postulación ya aprobada (los enlaces vencen).
//
// Secretos: RESEND_API_KEY y CORREO_REMITENTE (opcionales, para el correo al prestador) y SITIO_URL (opcional:
// dirección de Walvo si no llega la que manda el navegador del administrador). Ahí llega el enlace y ahí se entra.

import { ErrorVisible, esUuid, json, leerJson, urlDelSitio } from '../_compartido/http.ts';
import { enviarCorreo, esc } from '../_compartido/correo.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Deps = { db: Db; env: (k: string) => string | undefined; fetch: typeof fetch };
type Cuenta = { id: string; ya_entro: boolean };

async function buscarCuenta(db: Db, correo: string): Promise<Cuenta | null> {
  const { data, error } = await db.rpc('cuenta_por_correo', { p_correo: correo });
  if (error) throw error;
  return data?.[0] ?? null;
}

async function enlaceParaClave(db: Db, correo: string, destino: string | undefined): Promise<string> {
  const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email: correo, options: { redirectTo: destino } });
  if (error) throw error;
  return data.properties.action_link;
}

// deno-lint-ignore no-explicit-any
async function avisarPrestador(deps: Deps, p: any, enlace: string | null, portal: string | undefined) {
  const paso = enlace
    ? 'Para entrar, crea tu clave con este enlace. Vence pronto, así que úsalo apenas puedas:'
    : 'Entra con tu correo y la clave que ya usas en Walvo:';
  const destino = enlace || portal;
  if (!destino) return { enviado: false, motivo: 'sin_enlace' };
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#111">
    <p>Hola, ${esc(p.contacto.split(' ')[0])}:</p>
    <p>Aprobamos tu postulación para ofrecer servicios en Walvo como <strong>${esc(p.nombre)}</strong>.</p>
    <p>${paso}</p>
    <p><a href="${esc(destino)}">${enlace ? 'Crear mi clave' : 'Entrar como prestador'}</a></p>
    ${portal ? `<p>Después, entra en <a href="${esc(portal)}">${esc(portal)}</a> con «Entrar» y elige «Prestador de servicios».</p>` : ''}
    <p>Tu usuario es este correo: ${esc(p.correo)}</p>
  </div>`;
  const texto = `Hola, ${p.contacto.split(' ')[0]}:\n\nAprobamos tu postulación para ofrecer servicios en Walvo como ${p.nombre}.\n\n`
    + `${paso}\n${destino}\n\n${portal ? `Después, entra en ${portal} con «Entrar» y elige «Prestador de servicios».\n\n` : ''}Tu usuario es este correo: ${p.correo}`;
  return enviarCorreo(deps.env, deps.fetch, { para: p.correo, asunto: 'Tu postulación a Walvo fue aprobada', html, texto });
}

export async function aprobarPostulacion(req: Request, deps: Deps): Promise<Response> {
  const { db, env } = deps;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new ErrorVisible('Inicia sesión como administrador', 401);
  const { data: quien, error: errSesion } = await db.auth.getUser(token);
  if (errSesion || !quien?.user) throw new ErrorVisible('Tu sesión venció. Vuelve a entrar.', 401);
  const { data: yo } = await db.from('usuarios').select('es_admin').eq('id', quien.user.id).maybeSingle();
  if (!yo?.es_admin) throw new ErrorVisible('Solo un administrador de Walvo aprueba postulaciones', 403);

  const { id, portal, nuevoEnlace } = await leerJson(req);
  if (!esUuid(id)) throw new ErrorVisible('Falta la postulación');
  const { data: p, error } = await db.from('postulaciones').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!p) throw new ErrorVisible('No encontramos esa postulación', 404);
  const destino = urlDelSitio(portal, req) || env('SITIO_URL') || undefined;

  if (nuevoEnlace) {
    if (p.estado !== 'aprobada') throw new ErrorVisible('Esta postulación no está aprobada', 409);
    const cuenta = await buscarCuenta(db, p.correo);
    if (!cuenta) throw new ErrorVisible('La cuenta de este prestador ya no existe', 404);
    const enlace = await enlaceParaClave(db, p.correo, destino);
    const aviso = await avisarPrestador(deps, p, enlace, destino);
    return json(200, { correo: p.correo, enlace: aviso.enviado ? null : enlace, correoEnviado: aviso.enviado, portal: destino ?? null });
  }

  if (p.estado !== 'pendiente') throw new ErrorVisible('Esta postulación ya fue revisada', 409);
  let cuenta = await buscarCuenta(db, p.correo);
  const cuentaNueva = !cuenta;
  if (!cuenta) {
    const { data, error: errCrear } = await db.auth.admin.createUser({
      email: p.correo, email_confirm: true, user_metadata: { nombre: p.contacto },
    });
    if (errCrear) throw errCrear;
    cuenta = { id: data.user.id, ya_entro: false };
  }
  const { data: prestadorId, error: errAprobar } = await db.rpc('aprobar_postulacion',
    { p_id: p.id, p_usuario: cuenta.id, p_admin: quien.user.id });
  if (errAprobar) {
    if (cuentaNueva) await db.auth.admin.deleteUser(cuenta.id);   // no deja cuentas sueltas
    throw new ErrorVisible(errAprobar.message, 409);
  }
  // Quien ya usaba Walvo como cliente sigue con su clave; una cuenta nueva necesita crear la suya.
  const enlace = cuenta.ya_entro ? null : await enlaceParaClave(db, p.correo, destino);
  const aviso = await avisarPrestador(deps, p, enlace, destino);
  return json(200, {
    prestadorId, correo: p.correo, cuentaNueva, yaTeniaClave: cuenta.ya_entro,
    enlace: aviso.enviado ? null : enlace, correoEnviado: aviso.enviado, portal: destino ?? null,
  });
}

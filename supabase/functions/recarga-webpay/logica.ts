// Recarga del saldo en Walvo con Webpay Plus de Transbank (API REST v1.2).
//
// 1. POST { monto, volver } con la sesión del cliente: crea la recarga pendiente (iniciar_recarga_webpay),
//    abre la transacción en Transbank y responde { url, token }. El navegador envía token_ws a esa url
//    con un formulario POST y la persona paga en Webpay.
// 2. Transbank devuelve a la persona a esta misma función (GET, o POST con formulario):
//    - token_ws: terminó el pago. Se confirma con PUT /transactions/{token} y se abona solo si Transbank
//      responde AUTHORIZED, código 0 y el mismo monto pedido (cerrar_recarga_webpay).
//    - TBK_TOKEN: la persona anuló el pago en Webpay.
//    - Solo TBK_ORDEN_COMPRA: se acabó el tiempo para pagar.
//    Después la redirige al sitio, a #/saldo?recarga=<aprobada|rechazada|anulada|error>.
//
// Secretos:
//   TBK_AMBIENTE           'integracion' (por defecto) o 'produccion'.
//   TBK_CODIGO_COMERCIO    código de comercio de Webpay Plus (solo producción).
//   TBK_API_KEY            llave secreta que entrega Transbank (solo producción). Nunca en el repositorio.
//   SITIO_URL              opcional: página a la que se vuelve si no se conoce la del navegador.
// En integración se usan las credenciales públicas de prueba que publica Transbank en sus SDK oficiales
// (no mueven dinero real; se paga con las tarjetas de prueba de Transbank).

import { CORS, ErrorVisible, json, leerJson, urlDelSitio } from '../_compartido/http.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Deps = { db: Db; env: (k: string) => string | undefined; fetch: typeof fetch };

export const INTEGRACION = {
  host: 'https://webpay3gint.transbank.cl',
  codigo: '597055555532',
  clave: '579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C',
};
export const HOST_PRODUCCION = 'https://webpay3g.transbank.cl';
const RUTA = '/rswebpaytransaction/api/webpay/v1.2/transactions';

export function credenciales(env: Deps['env']) {
  if ((env('TBK_AMBIENTE') || 'integracion').trim().toLowerCase() === 'produccion') {
    const codigo = env('TBK_CODIGO_COMERCIO'), clave = env('TBK_API_KEY');
    if (!codigo || !clave) throw new ErrorVisible('Webpay todavía no está habilitado para pagos reales. Recarga por transferencia.', 503);
    return { ambiente: 'produccion', host: HOST_PRODUCCION, codigo, clave };
  }
  return { ambiente: 'integracion', ...INTEGRACION };
}

// deno-lint-ignore no-explicit-any
async function transbank(deps: Deps, metodo: string, ruta: string, cuerpo?: unknown): Promise<any> {
  const c = credenciales(deps.env);
  const r = await deps.fetch(c.host + RUTA + ruta, {
    method: metodo,
    headers: { 'Tbk-Api-Key-Id': c.codigo, 'Tbk-Api-Key-Secret': c.clave, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Transbank respondió ${r.status}: ${datos?.error_message || 'sin detalle'}`);
  return datos;
}

async function cerrar(db: Db, orden: string, estado: string, extra: { monto?: number; autorizacion?: string; detalle?: string } = {}) {
  const { data, error } = await db.rpc('cerrar_recarga_webpay', { p_orden: orden, p_estado: estado,
    p_monto: extra.monto ?? null, p_autorizacion: extra.autorizacion ?? null, p_detalle: extra.detalle ?? null });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

// 1. El cliente pide recargar.
export async function crearRecarga(req: Request, deps: Deps): Promise<Response> {
  const { db, env } = deps;
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) throw new ErrorVisible('Inicia sesión para recargar tu saldo', 401);
  const { data: quien, error: errSesion } = await db.auth.getUser(jwt);
  if (errSesion || !quien?.user) throw new ErrorVisible('Tu sesión venció. Vuelve a entrar.', 401);

  const d = await leerJson(req);
  const monto = Number(d.monto);
  if (!Number.isInteger(monto) || monto < 1000 || monto > 1000000) throw new ErrorVisible('La recarga debe ser de $1.000 a $1.000.000');
  const volver = urlDelSitio(d.volver, req) || env('SITIO_URL') || null;
  if (!volver) throw new ErrorVisible('No pudimos saber a qué página volver después de pagar');
  const c = credenciales(env);   // antes de crear nada: en producción sin credenciales responde 503

  const { data: fila, error } = await db.rpc('iniciar_recarga_webpay', { p_usuario: quien.user.id, p_monto: monto, p_volver: volver });
  if (error) throw new ErrorVisible(error.message);
  const recarga = Array.isArray(fila) ? fila[0] : fila;

  let t;
  try {
    t = await transbank(deps, 'POST', '', { buy_order: recarga.orden_compra, session_id: recarga.id, amount: monto,
      return_url: `${env('SUPABASE_URL')}/functions/v1/recarga-webpay` });
    if (!t?.token || !t?.url) throw new Error('Transbank no devolvió token');
  } catch (e) {
    console.error(e);
    await cerrar(db, recarga.orden_compra, 'anulada', { detalle: 'No se pudo abrir el pago en Webpay.' });
    throw new ErrorVisible('No pudimos abrir Webpay. Intenta de nuevo en un momento.', 502);
  }
  const { error: errToken } = await db.from('recargas').update({ token_pasarela: t.token }).eq('id', recarga.id);
  if (errToken) throw errToken;
  return json(200, { url: t.url, token: t.token, ambiente: c.ambiente });
}

// 2. Transbank devuelve a la persona.
async function parametros(req: Request): Promise<URLSearchParams> {
  const p = new URL(req.url).searchParams;
  if (req.method === 'POST') {
    const cuerpo = new URLSearchParams(await req.text().catch(() => ''));
    for (const [k, v] of cuerpo) if (!p.has(k)) p.set(k, v);
  }
  return p;
}

const irA = (volver: string | null, estado: string) =>
  new Response(null, { status: 303, headers: { Location: `${volver || ''}#/saldo?recarga=${estado}`, 'Cache-Control': 'no-store' } });

async function buscar(db: Db, campo: 'token_pasarela' | 'orden_compra', valor: string | null) {
  if (!valor || valor.length > 64) return null;
  const { data } = await db.from('recargas').select('id, orden_compra, volver, estado, monto_clp')
    .eq(campo, valor).eq('medio', 'webpay').maybeSingle();
  return data ?? null;
}

export async function retornoWebpay(req: Request, deps: Deps): Promise<Response> {
  const { db, env } = deps;
  const p = await parametros(req);
  const tokenWs = p.get('token_ws'), tbkToken = p.get('TBK_TOKEN'), orden = p.get('TBK_ORDEN_COMPRA');
  const porDefecto = env('SITIO_URL') || null;

  const recarga = tokenWs && !tbkToken ? await buscar(db, 'token_pasarela', tokenWs)
    : tbkToken ? await buscar(db, 'token_pasarela', tbkToken)
    : await buscar(db, 'orden_compra', orden);
  if (!recarga) return irA(porDefecto, 'error');
  // Recargar la página de vuelta no confirma dos veces: se muestra el resultado que ya quedó.
  if (recarga.estado !== 'pendiente') return irA(recarga.volver || porDefecto, recarga.estado);

  if (!tokenWs || tbkToken) {
    const detalle = tbkToken ? 'Anulaste el pago en Webpay.' : 'Se acabó el tiempo para pagar en Webpay.';
    const r = await cerrar(db, recarga.orden_compra, 'anulada', { detalle });
    return irA(recarga.volver || porDefecto, r?.estado || 'anulada');
  }

  // deno-lint-ignore no-explicit-any
  let t: any;
  try {
    t = await transbank(deps, 'PUT', `/${encodeURIComponent(tokenWs)}`);
  } catch (e) {
    // Si la confirmación falló en el camino, se pregunta el estado para no perder un pago que sí se autorizó.
    console.error(e);
    t = await transbank(deps, 'GET', `/${encodeURIComponent(tokenWs)}`).catch(() => null);
  }
  const autorizado = t && t.status === 'AUTHORIZED' && Number(t.response_code) === 0 && t.buy_order === recarga.orden_compra;
  const r = await cerrar(db, recarga.orden_compra, autorizado ? 'aprobada' : 'rechazada', autorizado
    ? { monto: Number(t.amount), autorizacion: String(t.authorization_code ?? ''), detalle: 'Pago autorizado por Webpay.' }
    : { detalle: t ? 'Webpay rechazó el pago.' : 'No pudimos confirmar el pago con Webpay.' });
  return irA(recarga.volver || porDefecto, r?.estado || 'error');
}

// Puerta de entrada: el navegador del cliente llama con JSON; Transbank vuelve con GET o con un formulario.
export async function manejar(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const esJson = (req.headers.get('content-type') || '').includes('application/json');
  try {
    if (req.method === 'POST' && esJson) return await crearRecarga(req, deps);
    if (req.method === 'GET' || req.method === 'POST') return await retornoWebpay(req, deps);
    return json(405, { error: 'Método no permitido' });
  } catch (e) {
    if (e instanceof ErrorVisible) return json(e.status, { error: e.message });
    console.error(e);
    if (!esJson) return irA(deps.env('SITIO_URL') || null, 'error');
    return json(500, { error: 'No pudimos completar la recarga. Intenta de nuevo en un momento.' });
  }
}

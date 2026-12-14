// Piezas comunes de las Edge Functions de Walvo. Las carpetas que empiezan con "_" no se publican como función.

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Error con un mensaje que se le puede mostrar a la persona. Cualquier otro error se responde con un texto genérico.
export class ErrorVisible extends Error {
  status: number;
  constructor(mensaje: string, status = 400) { super(mensaje); this.status = status; }
}

export function servir(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'Usa POST' });
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof ErrorVisible) return json(e.status, { error: e.message });
      console.error(e);
      return json(500, { error: 'No pudimos completar la operación. Intenta de nuevo en un momento.' });
    }
  };
}

export async function leerJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const d = await req.json();
    return d && typeof d === 'object' ? d : {};
  } catch {
    throw new ErrorVisible('La solicitud no trae datos válidos');
  }
}

export const esUuid = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);

// Dirección de una página del sitio que manda el navegador. Solo se acepta si es del mismo origen que la
// solicitud (https, o localhost para probar). Sin origen conocido no se acepta y se usa la de los secretos.
export function urlDelSitio(valor: unknown, req: Request): string | null {
  if (typeof valor !== 'string') return null;
  try {
    const u = new URL(valor);
    const origen = req.headers.get('origin');
    if (!origen || u.origin !== origen) return null;
    if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) return null;
    u.hash = ''; u.search = '';
    return u.toString();
  } catch {
    return null;
  }
}

// Dirección del sitio guardada en los secretos (SITIO_URL). Solo se acepta https, o localhost para probar,
// y sin búsqueda ni ancla. Es la única dirección que va en correos a terceros: nunca la que manda el navegador,
// porque cualquiera puede llamar a la función con un origen y una dirección inventados.
export function urlConfigurada(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return null;
  try {
    const u = new URL(valor.trim());
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return null;
    if (u.username || u.password) return null;
    u.hash = ''; u.search = '';
    return u.toString();
  } catch {
    return null;
  }
}

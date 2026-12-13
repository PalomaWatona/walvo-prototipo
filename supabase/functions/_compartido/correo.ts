// Envío de correos con Resend (https://resend.com). Usa los secretos de las Edge Functions:
//   RESEND_API_KEY    clave de la API de Resend. Sin ella no se envía nada y el resto sigue funcionando.
//   CORREO_REMITENTE  remitente, por ejemplo "Walvo <avisos@tudominio.cl>". Sin dominio verificado en Resend,
//                     el remitente de prueba onboarding@resend.dev solo puede escribirle al dueño de la cuenta de Resend.

type Env = (clave: string) => string | undefined;
type Fetch = typeof fetch;

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export async function enviarCorreo(env: Env, fetchFn: Fetch,
  { para, asunto, html, texto }: { para: string; asunto: string; html: string; texto: string }) {
  const clave = env('RESEND_API_KEY');
  if (!clave) return { enviado: false, motivo: 'sin_configurar' };
  const r = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env('CORREO_REMITENTE') || 'Walvo <onboarding@resend.dev>',
      to: [para],
      subject: asunto.replace(/[\r\n]+/g, ' ').slice(0, 200),
      html,
      text: texto,
    }),
  });
  if (!r.ok) {
    console.error('Resend respondió', r.status, await r.text());
    return { enviado: false, motivo: 'error' };
  }
  return { enviado: true, motivo: null };
}

// Avisa por correo al administrador de Walvo que llegó una postulación de prestador.
// La llama el navegador justo después de enviar el formulario, con el id de la postulación.
// No confía en lo que manda el navegador: lee la postulación con la clave de servidor y solo avisa una vez,
// si está pendiente y se creó hace menos de una hora. El enlace al panel sale solo de SITIO_URL: la función es
// pública, así que una dirección que llegue en la solicitud podría llevar el correo del administrador a un sitio falso.
//
// Secretos: AVISO_CORREO (a quién avisar), RESEND_API_KEY, CORREO_REMITENTE (opcional) y SITIO_URL (opcional,
// dirección del sitio para el enlace al panel; sin ella, el correo dice dónde revisarla, sin enlace).

import { ErrorVisible, esUuid, json, leerJson, urlConfigurada } from '../_compartido/http.ts';
import { enviarCorreo, esc } from '../_compartido/correo.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
type Deps = { db: Db; env: (k: string) => string | undefined; fetch: typeof fetch };

export async function avisarPostulacion(req: Request, { db, env, fetch }: Deps): Promise<Response> {
  const { id } = await leerJson(req);
  if (!esUuid(id)) throw new ErrorVisible('Falta la postulación');
  const para = env('AVISO_CORREO');
  if (!para || !env('RESEND_API_KEY')) return json(200, { enviado: false, motivo: 'sin_configurar' });

  // Se marca antes de enviar, para que dos llamadas seguidas no manden dos correos.
  const haceUnaHora = new Date(Date.now() - 3600e3).toISOString();
  const { data: filas, error } = await db.from('postulaciones').update({ aviso_enviado_en: new Date().toISOString() })
    .eq('id', id).eq('estado', 'pendiente').is('aviso_enviado_en', null).gte('creado_en', haceUnaHora).select('*');
  if (error) throw error;
  const p = filas?.[0];
  if (!p) return json(200, { enviado: false, motivo: 'ya_avisada' });

  const [cats, coms, archivos] = await Promise.all([
    db.from('categorias').select('nombre').in('id', p.categorias),
    db.from('comunas').select('nombre').in('id', p.comunas),
    db.storage.from('postulaciones').list(p.id),
  ]);
  const base = urlConfigurada(env('SITIO_URL')) || '';
  const panel = base ? base.replace(/#.*$/, '') + '#/admin/verificaciones' : '';
  const filasDatos: [string, string][] = [
    ['Tipo', p.tipo === 'empresa' ? 'Empresa con técnicos' : 'Trabaja por su cuenta'],
    ['Nombre o razón social', p.nombre],
    ['RUT', p.rut],
    ['Contacto', p.contacto],
    ['Correo', p.correo],
    ['Teléfono', p.telefono || 'No lo indicó'],
    ['Tipo de servicio', (cats.data || []).map((c: { nombre: string }) => c.nombre).join(', ')],
    ['Detalle del servicio', p.servicio_detalle || 'No lo indicó'],
    ['Comunas', (coms.data || []).map((c: { nombre: string }) => c.nombre).join(', ')],
    ['Documentos adjuntos', String((archivos.data || []).length)],
    ['Experiencia', p.descripcion || ''],
  ];
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#111">
    <p>Llegó una postulación para ofrecer servicios en Walvo. Queda pendiente hasta que la apruebes o la rechaces.</p>
    <table cellpadding="6" style="border-collapse:collapse">${filasDatos.map(([k, v]) =>
      `<tr><td style="color:#555;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
    ${panel ? `<p><a href="${esc(panel)}">Revisar en el panel de Walvo</a> (Verificaciones)</p>` : '<p>Revísala en el panel de administración de Walvo, en Verificaciones.</p>'}
  </div>`;
  const texto = 'Llegó una postulación para ofrecer servicios en Walvo.\n\n'
    + filasDatos.map(([k, v]) => `${k}: ${v}`).join('\n')
    + `\n\n${panel ? 'Revísala en ' + panel : 'Revísala en el panel de administración de Walvo, en Verificaciones.'}`;

  const r = await enviarCorreo(env, fetch, { para, asunto: `Nueva postulación de prestador: ${p.nombre}`, html, texto });
  if (!r.enviado) await db.from('postulaciones').update({ aviso_enviado_en: null }).eq('id', p.id);
  return json(200, r);
}

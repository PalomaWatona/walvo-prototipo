import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { servir } from '../_compartido/http.ts';
import { avisarPostulacion } from './logica.ts';

// Sin verificación de JWT en la puerta (config.jsonc): la llama el formulario público, sin sesión.
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(servir(req => avisarPostulacion(req, { db, env: k => Deno.env.get(k), fetch })));

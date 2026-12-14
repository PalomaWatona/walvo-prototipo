import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { servir } from '../_compartido/http.ts';
import { aprobarPostulacion } from './logica.ts';

// Sin verificación de JWT en la puerta (config.jsonc), porque el proyecto usa las claves nuevas de Supabase:
// la función comprueba ella misma la sesión del administrador con auth.getUser().
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(servir(req => aprobarPostulacion(req, { db, env: k => Deno.env.get(k), fetch })));

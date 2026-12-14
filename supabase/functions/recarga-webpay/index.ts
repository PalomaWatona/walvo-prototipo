import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { manejar } from './logica.ts';

// Sin verificación de JWT en la puerta (config.jsonc): Transbank devuelve a la persona aquí sin sesión de Supabase,
// y al crear la recarga la función comprueba ella misma la sesión del cliente con auth.getUser().
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(req => manejar(req, { db, env: k => Deno.env.get(k), fetch }));

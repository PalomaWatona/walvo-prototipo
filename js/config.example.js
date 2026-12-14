// Copia este archivo como js/config.js y reemplaza los dos valores con los de tu proyecto de Supabase
// (Project Settings > API: "Project URL" y la clave pública "anon" o "publishable").
// Nunca pongas aquí la clave service_role ni la secret key: esas dan acceso total a la base.
// Si js/config.js no existe o tiene estos valores de ejemplo, el prototipo usa datos locales del navegador.
window.WALVO_CONFIG = {
  supabaseUrl: 'https://TU-PROYECTO.supabase.co',
  supabaseAnonKey: 'TU_CLAVE_PUBLICA',
  // Opcional. Mapas (js/mapa.js): sin esta parte se usan el mapa de OpenStreetMap y el buscador Nominatim, gratis y sin clave.
  // buscarDirecciones: false apaga el buscador de direcciones (el mapa sigue funcionando tocándolo).
  // teselas y nominatim permiten cambiar a otro proveedor o a una instalación propia (ver README, «Mapas»).
  // mapas: { buscarDirecciones: true, teselas: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', nominatim: 'https://nominatim.openstreetmap.org' },
};

// Fotos del trabajo terminado que el cliente sube con su reseña.
// Los límites calzan con la migración 20261217013700_fotos_en_resenas.sql (tests/fotos-resena.test.js lo revisa).
// Antes de subirla, cada foto se achica y se vuelve a guardar como JPEG: pesa menos y pierde los datos
// ocultos de la cámara, como la ubicación GPS de la casa del cliente.
const FOTOS_RESENA = (() => {
  const MAX = 4;                         // fotos por reseña (check de resenas.fotos)
  const MAX_BYTES = 5 * 1024 * 1024;     // límite del bucket "resenas"
  const MAX_ORIGINAL = 25 * 1024 * 1024; // lo que se acepta del teléfono antes de achicarla
  const LADO = 1600;                     // lado mayor de la foto que se sube
  const TIPO = 'image/jpeg';             // el bucket acepta solo JPEG

  // Revisa lo que eligió el cliente. Devuelve el texto del problema o null si está bien.
  function revisar(archivos) {
    const lista = Array.from(archivos || []);
    if (lista.length > MAX) return `Puedes subir hasta ${MAX} fotos por reseña`;
    for (const a of lista) {
      if (!/^image\//.test(a.type || '')) return `«${a.name}» no es una foto`;
      if (a.size > MAX_ORIGINAL) return `«${a.name}» es muy pesada. Elige una de menos de 25 MB`;
    }
    return null;
  }

  // Medidas finales: el lado mayor queda en "lado" como máximo, sin agrandar fotos chicas.
  function medidas(ancho, alto, lado = LADO) {
    const f = Math.min(1, lado / Math.max(ancho, alto));
    return { ancho: Math.max(1, Math.round(ancho * f)), alto: Math.max(1, Math.round(alto * f)) };
  }

  // Achica la foto y la devuelve como JPEG (Blob), con la orientación correcta y sin metadatos.
  async function preparar(archivo, lado = LADO) {
    let imagen;
    try {
      imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    } catch (e) {
      throw new Error(`No pudimos abrir «${archivo.name}». Prueba con una foto JPG o PNG`);
    }
    const { ancho, alto } = medidas(imagen.width, imagen.height, lado);
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto);   // un PNG transparente queda con fondo blanco
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    imagen.close?.();
    for (const calidad of [0.85, 0.7, 0.55]) {
      const blob = await new Promise(ok => lienzo.toBlob(ok, TIPO, calidad));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
    throw new Error(`«${archivo.name}» sigue muy pesada. Prueba con otra foto`);
  }

  return { MAX, MAX_BYTES, LADO, TIPO, revisar, medidas, preparar };
})();

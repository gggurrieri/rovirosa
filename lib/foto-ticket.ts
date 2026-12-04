// Achica la foto del ticket en el celular antes de mandarla: con Starlink o poca señal,
// una foto de 4 MB tarda; un JPEG de 1280 px, legible, pesa unos 150 KB.
// Solo navegador (usa canvas).

import { FOTO_MAXIMA } from "./gastos";

const LADOS = [1280, 1024, 800];
const CALIDADES = [0.72, 0.6, 0.48];

/** Devuelve un data URL JPEG debajo de FOTO_MAXIMA, o null si la imagen no se puede leer. */
export async function achicarFoto(archivo: File): Promise<string | null> {
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    for (const lado of LADOS) {
      const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height));
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.max(1, Math.round(imagen.width * escala));
      lienzo.height = Math.max(1, Math.round(imagen.height * escala));
      const ctx = lienzo.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#fff"; // un PNG con transparencia no queda negro
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      for (const calidad of CALIDADES) {
        const url = lienzo.toDataURL("image/jpeg", calidad);
        if (url.startsWith("data:image/jpeg;base64,") && url.length <= FOTO_MAXIMA) return url;
      }
    }
    return null;
  } finally {
    imagen.close();
  }
}

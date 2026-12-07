// ¿La llave verificó a la PERSONA (Face ID, huella o PIN del equipo) y no solo que alguien la tocó?
// Lo dice una marca dentro de la respuesta firmada de la llave ("authenticatorData"): el byte 32
// trae las banderas; 0x01 = alguien presente (UP) y 0x04 = persona verificada (UV).
// Supabase no deja exigirlo desde su configuración, así que lo revisa nuestro servidor.
// La marca va firmada junto con el desafío: no se puede cambiar sin invalidar la firma.

const PRESENTE = 0x01;
const VERIFICADA = 0x04;

export function personaVerificada(authenticatorDataB64u: string): boolean {
  let datos: Buffer;
  try {
    datos = Buffer.from(authenticatorDataB64u, "base64url");
  } catch {
    return false;
  }
  // 32 bytes del hash del dominio + 1 byte de banderas + 4 del contador, como mínimo
  if (datos.length < 37) return false;
  const banderas = datos[32];
  return (banderas & PRESENTE) !== 0 && (banderas & VERIFICADA) !== 0;
}

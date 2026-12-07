import "server-only";
import { type DatosRecibo, generarPDFRecibo } from "./recibos";

const texto = (t: string, status: number) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** El PDF del recibo como respuesta (o el error), igual desde el link público y desde la app. */
export async function respuestaRecibo(data: unknown, error: { message: string } | null): Promise<Response> {
  if (error) {
    console.error("[recibo]", error.message);
    return texto("No se pudo armar el recibo. Probá de nuevo en un rato.", 503);
  }
  if (!data) return texto("Este recibo no existe.", 404);
  const d = data as DatosRecibo;
  const datos: DatosRecibo = {
    ...d,
    numero: Number(d.numero),
    monto_centavos: Number(d.monto_centavos),
    a_favor_centavos: Number(d.a_favor_centavos),
    aplicaciones: (d.aplicaciones ?? []).map((a) => ({ ...a, viaje: Number(a.viaje), monto_centavos: Number(a.monto_centavos) })),
  };
  let pdf: Uint8Array;
  try {
    pdf = await generarPDFRecibo(datos);
  } catch (e) {
    console.error("[recibo] no se pudo armar el PDF", datos.numero, e);
    return texto("No se pudo armar el recibo. Avisale a la transportista.", 500);
  }
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="recibo-${String(datos.numero).padStart(4, "0")}.pdf"`,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  });
}

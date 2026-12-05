// Constancia de entrega en PDF. Se abre sin sesión con su link secreto (se le manda al
// cliente por WhatsApp); trae nombre y DNI de quien recibió y la firma, nunca precios.
import { type DatosConstancia, generarPDF, MAX_BYTES_FOTOS_PDF } from "@/lib/constancias";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";
import { bajarFotoPublica } from "@/lib/supabase/servicio";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: RouteContext<"/constancia/[token]">) {
  const { token } = await ctx.params;
  if (!TOKEN_SECRETO.test(token)) return noEncontrada();
  const { data, error } = await crearClienteAnonimo().rpc("constancia_publica", { p_token: token });
  if (error) {
    console.error("[constancia]", error.message);
    return new Response("No se pudo armar la constancia. Probá de nuevo en un rato.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (!data) return noEncontrada();
  const d = data as DatosConstancia;
  // Fotos: solo las rutas que devolvió la base para este token vigente. Hasta 4 MB (las que no
  // entran se cuentan en el PDF); si alguna no baja, la constancia sale igual sin esa foto.
  const archivos = new Map<string, Uint8Array>();
  let peso = 0;
  for (const a of d.autos ?? []) {
    for (const f of a.fotos ?? []) {
      if (peso > MAX_BYTES_FOTOS_PDF) break;
      const b = await bajarFotoPublica(f.ruta);
      if (b) {
        archivos.set(f.ruta, b);
        peso += b.length;
      }
    }
  }
  let pdf: Uint8Array;
  try {
    pdf = await generarPDF(d, archivos);
  } catch (e) {
    console.error("[constancia] no se pudo armar el PDF", d.numero, e);
    return new Response("No se pudo armar la constancia. Avisale a la transportista.", { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="constancia-${d.numero}.pdf"`,
      // Datos personales: que no quede guardada en el equipo ni se cuele en otros sitios
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  });
}

function noEncontrada() {
  return new Response("Esta constancia no existe.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

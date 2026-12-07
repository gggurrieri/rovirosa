import { exigirAppRuta } from "@/lib/guardia";
// Descarga del ZIP con todos los datos de la empresa. POST (no GET): deja registro y tiene un
// límite por hora, así que no tiene que dispararse solo (un link precargado, un buscador).
import { NextResponse } from "next/server";
import { mismoOrigen } from "@/lib/bloqueo";
import { obtenerSesion } from "@/lib/datos";
import { leerTodo, registrarExportacion } from "@/lib/datos-exportacion";
import { archivosExportacion, nombreZip } from "@/lib/exportacion";
import { hoyEnArgentina, ZONA_HORARIA } from "@/lib/formato";
import { armarZip } from "@/lib/zip";

const volver = (request: Request, error: string) => NextResponse.redirect(new URL(`/mas/exportar?error=${error}`, request.url), 303);

/** Fecha y hora de Buenos Aires para los archivos del ZIP. */
function momentoAR(d: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, Number(x.value)]),
  );
  return { anio: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute, segundo: p.second };
}

export async function POST(request: Request) {
  const guardia = await exigirAppRuta(request);
  if ("respuesta" in guardia) return guardia.respuesta;
  // Del mismo sitio sí o sí: con Origin igual al host o, si el navegador no lo manda, Sec-Fetch-Site.
  const origen = request.headers.get("origin");
  const sitio = request.headers.get("sec-fetch-site");
  if (origen ? !mismoOrigen(origen, request.headers.get("host")) : sitio !== "same-origin") return new NextResponse(null, { status: 403 });
  const { perfil } = await obtenerSesion();
  if (perfil?.rol !== "dueno") return volver(request, "permiso");

  // Primero el registro: la base vuelve a revisar que sea el dueño y frena el abuso.
  const registro = await registrarExportacion({ version: 1 });
  if (!registro.ok) return volver(request, registro.error.startsWith("Exportaste muchas veces") ? "muchas" : "permiso");

  try {
    const ahora = new Date();
    const zip = armarZip(archivosExportacion(await leerTodo(), ahora), momentoAR(ahora));
    return new NextResponse(Buffer.from(zip), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${nombreZip(hoyEnArgentina(ahora))}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Exportación", e);
    return volver(request, "fallo");
  }
}

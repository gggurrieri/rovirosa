// En Next.js 16 el "middleware" se llama "proxy". En Netlify corre en los servidores "edge",
// que tardan en despertar: por eso ya NO revisa la sesión (eso lo hace lib/guardia.ts dentro del
// servidor principal, en cada pantalla, acción y descarga). Queda solo para cortar envíos grandes a
// los links públicos (chofer y seguimiento del cliente).
import { type NextRequest, NextResponse } from "next/server";

// Tope por ruta pública: el link del chofer manda firmas (unos 20 KB); el de seguimiento, solo el
// formulario «Pedir lugar» (menos de 2 KB).
const TOPE_ENTREGA = 400_000;
const TOPE_SEGUIMIENTO = 16_000;

export function proxy(request: NextRequest) {
  const seguimiento = request.nextUrl.pathname.startsWith("/seguimiento/");
  // En /seguimiento solo importa el envío del formulario (POST con «next-action»): lo demás sigue
  // de largo sin mirar nada (el matcher ya filtra por el encabezado; esto es por las dudas).
  if (request.method !== "POST" || (seguimiento && !request.headers.has("next-action"))) return NextResponse.next();
  // Sin largo declarado (por ejemplo, envío "por partes") no: los navegadores siempre lo mandan.
  const largo = request.headers.get("content-length");
  if (!largo || !/^\d+$/.test(largo)) return new NextResponse("Falta el largo del envío", { status: 411 });
  if (Number(largo) > (seguimiento ? TOPE_SEGUIMIENTO : TOPE_ENTREGA)) return new NextResponse("Demasiado grande", { status: 413 });
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/entrega/:path*",
    // Solo los envíos del formulario (las acciones de Next mandan «next-action»): abrir el link no pasa por acá
    { source: "/seguimiento/:path*", has: [{ type: "header", key: "next-action" }] },
  ],
};

// En Next.js 16 el "middleware" se llama "proxy". En Netlify corre en los servidores "edge",
// que tardan en despertar: por eso ya NO revisa la sesión (eso lo hace lib/guardia.ts dentro del
// servidor principal, en cada pantalla, acción y descarga). Queda solo para el link del chofer.
import { type NextRequest, NextResponse } from "next/server";

// Tope por ruta pública: el link del chofer manda firmas (unos 20 KB); el de seguimiento, solo
// textos cortos («Pedir lugar»: menos de 2 KB).
const TOPE: { prefijo: string; bytes: number }[] = [
  { prefijo: "/entrega/", bytes: 400_000 },
  { prefijo: "/seguimiento/", bytes: 16_000 },
];

export function proxy(request: NextRequest) {
  // Los links son públicos: se cortan de entrada los envíos grandes, así nadie gasta el plan
  // gratis mandando archivos enormes sin sesión.
  if (request.method === "POST") {
    // Sin largo declarado (por ejemplo, envío "por partes") tampoco: los navegadores siempre lo mandan.
    const largo = request.headers.get("content-length");
    if (!largo || !/^\d+$/.test(largo)) return new NextResponse("Falta el largo del envío", { status: 411 });
    const tope = TOPE.find((t) => request.nextUrl.pathname.startsWith(t.prefijo))?.bytes ?? 400_000;
    if (Number(largo) > tope) return new NextResponse("Demasiado grande", { status: 413 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/entrega/:path*", "/seguimiento/:path*"],
};

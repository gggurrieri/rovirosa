// En Next.js 16 el "middleware" se llama "proxy". En Netlify corre en los servidores "edge",
// que tardan en despertar: por eso ya NO revisa la sesión (eso lo hace lib/guardia.ts dentro del
// servidor principal, en cada pantalla, acción y descarga). Queda solo para el link del chofer.
import { type NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  // El link del chofer es público: se cortan de entrada los envíos de más de 400 KB (una firma
  // pesa unos 20 KB), así nadie gasta el plan gratis mandando archivos enormes sin sesión.
  if (request.method === "POST") {
    // Sin largo declarado (por ejemplo, envío "por partes") tampoco: los navegadores siempre lo mandan.
    const largo = request.headers.get("content-length");
    if (!largo || !/^\d+$/.test(largo)) return new NextResponse("Falta el largo del envío", { status: 411 });
    if (Number(largo) > 400_000) return new NextResponse("Demasiado grande", { status: 413 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/entrega/:path*"],
};

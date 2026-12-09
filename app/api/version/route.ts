// Versión publicada (ver next.config.ts). Pública y sin datos: solo el commit de la publicación.
// La consulta AvisoVersionNueva para saber si el celular tiene la app de una versión anterior.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ version: process.env.NEXT_PUBLIC_VERSION ?? "" }, { headers: { "cache-control": "no-store" } });
}

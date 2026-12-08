// Chequeo de salud: lo visita la base cada 10 minutos (salud_chequear) y GitHub cada 2 horas
// (respaldo, por si se cae Supabase entero). Responde si la app llega a la base y cuánto tardó.
// Público y sin datos: solo "ok" y un tiempo. Usa la clave pública (anon), como el navegador.
import { NextResponse } from "next/server";
import { crearClienteAnonimo } from "@/lib/supabase/anonimo";

export const dynamic = "force-dynamic";

export async function GET() {
  const desde = performance.now();
  let ok = false;
  try {
    const { data, error } = await crearClienteAnonimo().rpc("salud_ping");
    ok = !error && data === 1;
  } catch {}
  const base_ms = Math.round(performance.now() - desde);
  return NextResponse.json({ ok, base_ms }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}

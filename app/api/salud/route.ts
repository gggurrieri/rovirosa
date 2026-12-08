// Chequeo de salud: lo visita la base cada 10 minutos (salud_chequear) y GitHub cada 2 horas
// (respaldo, por si se cae Supabase entero). Responde si la app llega a la base y cuánto tardó.
// Público y sin datos: "ok", un tiempo y hace cuántos minutos corrió el chequeo automático de la
// base (si se frenó, la base no puede avisar: avisa GitHub). Usa la clave pública (anon).
import { NextResponse } from "next/server";
import { crearClienteAnonimo } from "@/lib/supabase/anonimo";

export const dynamic = "force-dynamic";

export async function GET() {
  const desde = performance.now();
  let ok = false;
  let chequeo_min: number | null = null;
  try {
    const { data, error } = await crearClienteAnonimo().rpc("salud_ping");
    ok = !error && Number.isInteger(data);
    if (ok) chequeo_min = data as number;
  } catch {}
  const base_ms = Math.round(performance.now() - desde);
  return NextResponse.json({ ok, base_ms, chequeo_min }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}

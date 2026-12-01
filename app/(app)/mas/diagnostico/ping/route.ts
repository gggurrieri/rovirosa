// Ida y vuelta al servidor sin consultar datos (pasa por el control de sesión, como cualquier pantalla).
export function GET() {
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

import { exigirAppRuta } from "@/lib/guardia";
// Ida y vuelta al servidor (pasa por el control de sesión, como cualquier pantalla).
// Con ?datos=1 hace además una consulta chica a la base: muestra cuánto suma la distancia a Supabase.
import { crearClienteServidor } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const guardia = await exigirAppRuta(request);
  if ("respuesta" in guardia) return guardia.respuesta;
  if (new URL(request.url).searchParams.get("datos") === "1") {
    const supabase = await crearClienteServidor();
    await supabase.from("perfiles").select("nombre").limit(1);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

import { exigirAppRuta } from "@/lib/guardia";
// El recibo de un pago desde la app (dueño o administración): lo emite si todavía no tiene
// número (siempre el mismo después) y devuelve el PDF. Se abre con un <a> común, nunca con
// <Link>: así Next no lo pide de antemano y no se numeran recibos que nadie miró.
import { mensajeDeBase } from "@/lib/errores";
import { respuestaRecibo } from "@/lib/recibo-respuesta";
import { crearClienteServidor } from "@/lib/supabase/server";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: RouteContext<"/cobros/pagos/[id]/recibo">) {
  const guardia = await exigirAppRuta(_request);
  if ("respuesta" in guardia) return guardia.respuesta;
  const { id } = await params;
  if (!ES_UUID.test(id)) return new Response("No encontramos ese pago.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const supabase = await crearClienteServidor();
  const emitido = await supabase.rpc("emitir_recibo", { p_pago_id: id });
  if (emitido.error) return new Response(mensajeDeBase(emitido.error), { status: 409, headers: { "content-type": "text/plain; charset=utf-8" } });
  const { data, error } = await supabase.rpc("recibo_publico", { p_token: (emitido.data as { token: string }).token });
  return respuestaRecibo(data, error);
}

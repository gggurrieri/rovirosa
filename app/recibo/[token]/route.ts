// Recibo de pago en PDF. Se abre sin sesión con su link secreto (se le manda al cliente por
// WhatsApp). Trae lo que el cliente ya sabe: monto, medio y a qué viajes se aplicó.
import { respuestaRecibo } from "@/lib/recibo-respuesta";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: RouteContext<"/recibo/[token]">) {
  const { token } = await ctx.params;
  if (!TOKEN_SECRETO.test(token)) return new Response("Este recibo no existe.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const { data, error } = await crearClienteAnonimo().rpc("recibo_publico", { p_token: token });
  return respuestaRecibo(data, error);
}

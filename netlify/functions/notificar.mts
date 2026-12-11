// Notificaciones en el celular (Web Push). Función programada de Netlify (plan gratis): cada 15
// minutos de 9 a 23 h de Argentina (12 a 2 h UTC). La base decide qué avisar y a quién
// (generar_notificaciones), esta función solo lo manda y avisa cómo salió (marcar_notificaciones).
// Sin la clave de servicio: entra con la clave pública (anon) más un secreto compartido
// (NOTIFICACIONES_SECRETO acá, «notificaciones_secreto» en el Vault de Supabase). Si falta algo, no hace nada.
import { createClient } from "@supabase/supabase-js";
import { enviadorWebPush, enviarTodas, type NotificacionPendiente } from "../../lib/push";

const notificar = async () => {
  const inicio = Date.now();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secreto = process.env.NOTIFICACIONES_SECRETO;
  const enviar = await enviadorWebPush();
  if (!url || !anon || !secreto || !enviar) {
    console.log("notificar: falta configuración, no se manda nada");
    return new Response("sin configurar");
  }
  const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await supabase.rpc("generar_notificaciones", { p_secreto: secreto });
  if (error || !data || data.error) {
    console.log("notificar: la base no dio las notificaciones", error?.code ?? data?.error ?? "sin datos");
    return new Response("error", { status: 500 });
  }
  if (data.omitido) return new Response("omitido");

  const pendientes = (data.notificaciones ?? []) as NotificacionPendiente[];
  if (pendientes.length === 0) return new Response("nada");
  // Las funciones programadas cortan a los 30 s: después de 18 s no se arranca otra tanda.
  const resultados = await enviarTodas(pendientes, enviar, 20, inicio + 18_000);
  const { data: marcadas, error: errorMarcar } = await supabase.rpc("marcar_notificaciones", { p_secreto: secreto, p_resultados: resultados });
  // Solo cantidades: nunca textos ni direcciones de los dispositivos.
  console.log("notificar", { pendientes: pendientes.length, enviadas: resultados.filter((r) => r.ok).length, marcadas, error: errorMarcar?.code });
  return new Response("ok");
};

export default notificar;

export const config = { schedule: "*/15 0-2,12-23 * * *" };

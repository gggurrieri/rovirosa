// Medición de los flujos clave (cuánto tardan y si fallan), para el tablero de salud y los
// avisos por Telegram. Se anota DESPUÉS de responder (after): no le agrega tiempo a la persona,
// y si anotar falla, la acción igual salió bien (nunca rompe nada).
// Solo flujo, tiempo, resultado, empresa y rol: sin nombres, montos ni datos de clientes.
import "server-only";
import { after } from "next/server";
import { clasificarError, codigoMail, resultadoMail, type Flujo, type Resultado } from "./salud";

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown> };
/** Error de la base (se clasifica solo) o el resultado ya decidido, para errores que no vienen de la base. */
type ErrorBase = { code?: string | null } | Exclude<Resultado, "ok"> | null | undefined;

const resultadoDe = (e: ErrorBase): Resultado => (typeof e === "string" ? e : clasificarError(e));
const codigoDe = (e: ErrorBase): string | null => (e && typeof e === "object" ? (e.code ?? null) : null);

/** "Ahora", para medir desde acá. */
export const inicio = () => performance.now();

/**
 * Anota un flujo hecho con sesión. `supabase` es el cliente de la acción (con la sesión de la
 * persona: la base saca la empresa y el rol de ahí). Llamarla antes de redirect().
 */
export function anotarFlujo(supabase: Rpc, flujo: Flujo, desde: number, error?: ErrorBase) {
  const ms = Math.round(performance.now() - desde);
  const resultado = resultadoDe(error);
  after(async () => {
    try {
      await supabase.rpc("registrar_flujo", { p_flujo: flujo, p_ms: ms, p_resultado: resultado, p_codigo: codigoDe(error) });
    } catch {}
  });
}

/** Lo mismo para el link del chofer (sin usuario): la base valida el link. */
export function anotarFlujoLink(supabase: Rpc, token: string, flujo: Extract<Flujo, "entrega_link" | "foto_link">, desde: number, error?: ErrorBase) {
  const ms = Math.round(performance.now() - desde);
  const resultado = resultadoDe(error);
  after(async () => {
    try {
      await supabase.rpc("registrar_flujo_link", { p_token: token, p_flujo: flujo, p_ms: ms, p_resultado: resultado, p_codigo: codigoDe(error) });
    } catch {}
  });
}

type ErrorAuth = { status?: number; code?: string | null } | null | undefined;

/**
 * Un pedido de mail a Supabase Auth, desde pantallas sin sesión («Olvidé mi contraseña», «Crear
 * usuario»). Solo el resultado y el tiempo: ni el email ni quién lo pidió. Si el SMTP falla, la
 * base avisa por Telegram (la pantalla no lo dice, para no revelar qué emails tienen usuario).
 * Recibe el pedido sin esperar: se anota cuando termina, aunque la pantalla ya haya respondido.
 */
export function anotarMail(supabase: Rpc, desde: number, pedido: PromiseLike<{ error: ErrorAuth }>) {
  // El secreto del servidor (el de las notificaciones): sin él la base no anota nada, así nadie
  // puede inventar avisos llamando con la clave pública. Si falta, no se mide.
  const secreto = process.env.NOTIFICACIONES_SECRETO;
  if (!secreto) return;
  after(async () => {
    try {
      let error: ErrorAuth;
      try {
        ({ error } = await pedido);
      } catch {
        error = { code: null }; // sin respuesta de Supabase: falla
      }
      const ms = Math.round(performance.now() - desde);
      await supabase.rpc("registrar_flujo_mail", { p_secreto: secreto, p_ms: ms, p_resultado: resultadoMail(error), p_codigo: codigoMail(error) });
    } catch {}
  });
}

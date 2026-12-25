/**
 * La llamada a la API de Anthropic, solo en el servidor. La clave vive en la variable de entorno
 * ANTHROPIC_API_KEY de Netlify y nunca llega al navegador. Sin clave (ni simulador), no hay IA:
 * el asistente sigue como beta.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Dependencias } from "./asistente";
import { llamarSimulado } from "./simulador";

let cliente: Anthropic | null = null;

// Falla cerrado: el simulador solo corre fuera de Netlify (CI y pruebas locales), nunca en un deploy.
const simulado = () =>
  process.env.ANTHROPIC_SIMULADO === "1" && !process.env.NETLIFY && !process.env.CONTEXT && !process.env.AWS_LAMBDA_FUNCTION_NAME;

/** ¿Hay con qué llamar a la API? Sin clave, el asistente queda en beta aunque la empresa tenga IA. */
export const iaConfigurada = () => simulado() || Boolean(process.env.ANTHROPIC_API_KEY);

export function llamadaAPI(): Dependencias["llamar"] | null {
  // El simulador nunca en producción, aunque alguien deje la variable puesta.
  if (simulado()) return (p) => llamarSimulado(p);
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) return null;
  // Sin reintentos: preferimos responder como la beta antes que hacer esperar más de unos segundos.
  cliente ??= new Anthropic({ apiKey: clave, maxRetries: 0 });
  const c = cliente;
  return (params, plazoMs) => c.messages.create(params, { timeout: Math.max(1000, Math.floor(plazoMs)) });
}

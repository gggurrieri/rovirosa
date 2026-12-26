/**
 * API de Anthropic simulada, para CI y las pruebas e2e (ANTHROPIC_SIMULADO=1): nunca llama a la API.
 * Elige una herramienta por palabras clave y, con los datos, responde copiando textos que vinieron en
 * ellos (así el verificador de números pasa). Unas palabras fuerzan los casos de borde:
 *   «inventá» → responde un número que no está en los datos (el verificador lo tiene que frenar);
 *   «caída»   → error de la API (vuelve a la beta);
 *   «negate»  → se niega (refusal);
 *   cualquier otra cosa sin herramienta → «todavía no lo sé responder».
 */
import type Anthropic from "@anthropic-ai/sdk";

type Entrada = Record<string, unknown> | ((pregunta: string) => Record<string, unknown>);
/** «Arrancó el V-0012» → estado_viaje con el código (o el destino) y el estado que se dijo. */
const entradaEstado = (p: string) => ({
  viaje: /V-\d{4}/i.exec(p)?.[0] ?? /(?:a|de)\s+([A-ZÁÉÍÓÚ][a-záéíóúñ]+)/.exec(p.split("<pregunta>").pop() ?? "")?.[1] ?? "Mendoza",
  estado: /entregu/i.test(p) ? "entregado" : /retir/i.test(p) ? "en_retiro" : "en_viaje",
});
const ELEGIR: [RegExp, string, Entrada][] = [
  [/arranc|sali[oó]|empez[oó]|retirando|entregu/i, "estado_viaje", entradaEstado],
  [/vencid/i, "cobros_vencidos", {}],
  [/deb|deud/i, "deudas_clientes", {}],
  [/cobr[eéa]|pag(os|aron)/i, "cobros_recibidos", { periodo: "este_mes" }],
  [/lugar/i, "lugares_libres", {}],
  [/patente|chasis|auto [A-Z]{2}\d/i, "buscar_auto", { texto: "AB123CD" }],
  [/ganancia|gané/i, "ganancia", { periodo: "este_mes" }],
  [/gast/i, "gastos_periodo", { periodo: "este_mes" }],
  [/factur/i, "resultados_mes", { periodo: "este_mes" }],
  [/chofer/i, "choferes", {}],
  [/unidad|cami[oó]n|camiones|service/i, "unidades", {}],
  [/cliente/i, "clientes", {}],
  [/viaje|salida|semana/i, "proximos_viajes", { periodo: "semana_que_viene" }],
];

function mensaje(contenido: Anthropic.ContentBlock[], stop: Anthropic.StopReason): Anthropic.Message {
  return {
    id: "msg_simulado",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: contenido,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 900, output_tokens: 60 },
  } as unknown as Anthropic.Message;
}
const texto = (t: string): Anthropic.ContentBlock => ({ type: "text", text: t, citations: null }) as Anthropic.ContentBlock;

/** Los textos de los datos que conviene repetir: montos y cantidades. */
function frasesDe(datos: unknown): string[] {
  const salida: string[] = [];
  const recorrer = (v: unknown, clave: string) => {
    if (salida.length >= 3) return;
    if (typeof v === "string" && /\$|\d{2}\/\d{2}\/\d{4}|V-\d{4}/.test(v)) salida.push(v);
    else if (typeof v === "number" && /^cantidad/.test(clave)) salida.push(`${clave.replace(/_/g, " ")}: ${v}`);
    else if (Array.isArray(v)) v.forEach((x) => recorrer(x, clave));
    else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => recorrer(x, k));
  };
  recorrer(datos, "");
  return salida;
}

export async function llamarSimulado(p: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> {
  const ultimo = p.messages[p.messages.length - 1];
  if (typeof ultimo.content === "string") {
    const pregunta = ultimo.content;
    if (/caída/i.test(pregunta)) throw Object.assign(new Error("Simulada: API caída"), { status: 529 });
    if (/negate/i.test(pregunta)) return mensaje([], "refusal");
    const disponibles = new Set((p.tools ?? []).map((t) => ("name" in t ? t.name : "")));
    const elegida = ELEGIR.find(([re, nombre]) => re.test(pregunta) && disponibles.has(nombre));
    if (!elegida) return mensaje([texto("Eso todavía no lo sé responder.")], "end_turn");
    const [, nombre, entrada] = elegida;
    const input = typeof entrada === "function" ? entrada(pregunta) : entrada;
    const pedido = { type: "tool_use", id: `toolu_sim_${p.messages.length}`, name: nombre, input } as Anthropic.ContentBlock;
    return mensaje([pedido], "tool_use");
  }
  // Volvieron los resultados de las herramientas: se responde con lo que trajeron.
  const resultados = (ultimo.content as Anthropic.ToolResultBlockParam[]).filter((b) => b.type === "tool_result");
  const primera = (p.messages[0].content as string) ?? "";
  if (/inventá/i.test(primera)) return mensaje([texto("Te deben $ 987.654.321.")], "end_turn");
  if (resultados.some((r) => r.is_error)) return mensaje([texto("No pude leer esos datos.")], "end_turn");
  const frases = resultados.flatMap((r) => {
    try {
      return frasesDe(JSON.parse(String(r.content)));
    } catch {
      return [];
    }
  });
  return mensaje([texto(frases.length ? `Según tus datos: ${frases.join(" · ")}.` : "No hay datos para eso.")], "end_turn");
}

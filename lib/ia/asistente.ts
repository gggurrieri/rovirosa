/**
 * Ciclo del asistente con IA: pregunta → el modelo pide herramientas → el servidor las corre con la
 * sesión de quien pregunta → el modelo redacta → el servidor verifica los números y agrega los links.
 *
 * No importa nada del servidor: recibe la llamada a la API y las herramientas desde afuera, así se
 * prueba con la API simulada (sin llamadas reales en CI).
 *
 * Si algo sale mal (API caída, sin crédito, se niega a responder, tarda demasiado, demasiadas vueltas),
 * devuelve un «fallback»: la action responde como la beta, sin mostrar nada técnico.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { formatearFecha, hoyEnArgentina } from "../formato";
import { INSTRUCCIONES, MODELO } from "./instrucciones";
import { nombraElViaje, type Propuesta, type ResultadoPropuesta } from "./propuestas";
import type { Enlace, Resultado } from "./resumenes";
import { codigosDe, verificarNumeros } from "./verificar-numeros";

export const MAX_VUELTAS = 4;
/** Herramientas por pregunta, sumando todas las vueltas. */
export const MAX_HERRAMIENTAS = 6;
export const MAX_TOKENS = 1500;
export const MAX_TEXTO = 1200;
/** Netlify corta las funciones a los 10 segundos (plan gratis): se responde antes. */
export const PLAZO_MS = 8000;

export type Corrida = { ok: true; resultado: Resultado } | { ok: false; error: string };

export type Dependencias = {
  /** Una llamada a la API de mensajes. `plazoMs`: lo que queda de tiempo. */
  llamar: (params: Anthropic.MessageCreateParamsNonStreaming, plazoMs: number) => Promise<Anthropic.Message>;
  herramientas: Anthropic.Tool[];
  correr: (nombre: string, entrada: unknown) => Promise<Corrida>;
  ahora?: () => number;
  hoy?: Date;
  /** Cuándo empezó el pedido (antes de las consultas a la base): el plazo de Netlify corre desde ahí. */
  inicio?: number;
};

export type MotivoFallback = "api" | "sin_credito" | "rechazo" | "lento" | "vueltas" | "largo" | "vacia";

export type Uso = { entrada: number; salida: number };

export type RespuestaIA =
  | {
      tipo: "datos";
      lineas: string[];
      enlaces: Enlace[];
      herramientas: string[];
      /** false: la redacción del modelo traía un número que no estaba en los datos; se muestra el resumen armado por código. */
      verificada: boolean;
      uso: Uso;
      /** Cambio de estado para confirmar con un botón: armado por código, nunca por el modelo. */
      propuesta?: Propuesta;
      /** Botones con la pregunta completa (por ejemplo, cuál de varios viajes). */
      opciones?: string[];
    }
  | { tipo: "sin_herramienta"; lineas: string[]; herramientas: string[]; uso: Uso }
  | { tipo: "fallback"; motivo: MotivoFallback; herramientas: string[]; uso: Uso };

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** El mensaje de la pregunta: la fecha de hoy (para que el modelo elija el período) y la pregunta marcada como dato. */
export function mensajePregunta(pregunta: string, hoy: Date): string {
  const fecha = hoyEnArgentina(hoy);
  const dia = DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()];
  return `Hoy es ${dia} ${formatearFecha(fecha)}.\n<pregunta>\n${pregunta.replace(/<\/?pregunta>/gi, "")}\n</pregunta>`;
}

/** Corta en MAX_TEXTO sin partir una palabra (ni un número) a la mitad. */
function cortar(t: string): string {
  return t.length <= MAX_TEXTO ? t : t.slice(0, MAX_TEXTO).replace(/\s+\S*$/, "") + "…";
}

/** Texto plano y corto: sin markdown, sin links (el botón lo pone la app), sin líneas vacías. */
export function limpiarTexto(texto: string): string[] {
  return texto
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/[*`#>]+|(?<![A-Za-zÁÉÍÓÚáéíóúñÑ0-9])_+|_+(?![A-Za-zÁÉÍÓÚáéíóúñÑ0-9])/g, "")
    .replace(/^[\s\S]*$/, cortar)
    .split(/\n+/)
    // Viñeta: «- » o «•», pero no el signo de un monto negativo («-$ 500.000»).
    .map((l) => l.replace(/^\s*(?:•|-(?!\s?(?:US)?\$))\s*/, "• ").replace(/[ \t]{2,}/g, " ").trim())
    .filter((l) => l !== "" && l !== "•");
}

function esSinCredito(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  const mensaje = e instanceof Error ? e.message : "";
  return status === 402 || (status === 400 && /credit|billing|balance/i.test(mensaje));
}

export async function responderConIA(pregunta: string, d: Dependencias): Promise<RespuestaIA> {
  const reloj = d.ahora ?? Date.now;
  const inicio = d.inicio ?? reloj();
  const uso: Uso = { entrada: 0, salida: 0 };
  const usadas: string[] = [];
  const resultados: Resultado[] = [];
  const nombres: string[] = [];
  const hoy = d.hoy ?? new Date();
  // Fuentes de números: los datos de las herramientas; de la pregunta, solo códigos y la fecha de hoy.
  const fuentes: string[] = [codigosDe(pregunta), formatearFecha(hoyEnArgentina(hoy))];
  const permitidas = new Set(d.herramientas.map((h) => h.name));
  const mensajes: Anthropic.MessageParam[] = [{ role: "user", content: mensajePregunta(pregunta, hoy) }];

  const fallback = (motivo: MotivoFallback): RespuestaIA => ({ tipo: "fallback", motivo, herramientas: usadas, uso });

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const queda = PLAZO_MS - (reloj() - inicio);
    if (queda < 1000) return fallback("lento");

    let r: Anthropic.Message;
    try {
      r = await d.llamar(
        {
          model: MODELO,
          max_tokens: MAX_TOKENS,
          system: INSTRUCCIONES,
          tools: d.herramientas,
          messages: mensajes,
          output_config: { effort: "low" },
        },
        queda,
      );
    } catch (e) {
      console.error("[asistente] API:", (e as { status?: number })?.status ?? (e instanceof Error ? e.name : "error"));
      if (esSinCredito(e)) return fallback("sin_credito");
      const nombre = (e as { name?: string })?.name ?? "";
      return fallback(/timeout|abort/i.test(nombre) ? "lento" : "api");
    }
    uso.entrada += (r.usage?.input_tokens ?? 0) + (r.usage?.cache_read_input_tokens ?? 0) + (r.usage?.cache_creation_input_tokens ?? 0);
    uso.salida += r.usage?.output_tokens ?? 0;

    if (r.stop_reason === "refusal") return fallback("rechazo");
    if (r.stop_reason === "max_tokens") return fallback("largo");

    if (r.stop_reason === "tool_use") {
      const pedidos = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      // Se agrega la respuesta entera (con su razonamiento) para no romper la conversación.
      mensajes.push({ role: "assistant", content: r.content });
      const respuestas: Anthropic.ToolResultBlockParam[] = [];
      for (const p of pedidos) {
        if (usadas.length >= MAX_HERRAMIENTAS) {
          respuestas.push({ type: "tool_result", tool_use_id: p.id, content: "Límite de consultas alcanzado: respondé con lo que ya tenés.", is_error: true });
          continue;
        }
        if (!permitidas.has(p.name)) {
          respuestas.push({ type: "tool_result", tool_use_id: p.id, content: "Esa herramienta no está disponible.", is_error: true });
          continue;
        }
        usadas.push(p.name);
        // Cada herramienta con lo que queda de plazo: si la base tarda, respondemos como la beta a tiempo.
        const resto = PLAZO_MS - (reloj() - inicio) - 300;
        if (resto < 300) return fallback("lento");
        const c = await Promise.race([d.correr(p.name, p.input), new Promise<"lento">((ok) => setTimeout(() => ok("lento"), resto))]);
        if (c === "lento") return fallback("lento");
        if (c.ok) {
          resultados.push(c.resultado);
          nombres.push(p.name);
          const json = JSON.stringify(c.resultado.datos);
          fuentes.push(json);
          respuestas.push({ type: "tool_result", tool_use_id: p.id, content: json });
        } else {
          respuestas.push({ type: "tool_result", tool_use_id: p.id, content: c.error, is_error: true });
        }
      }
      mensajes.push({ role: "user", content: respuestas });
      continue;
    }

    // Terminó (end_turn u otro final): la respuesta es el texto.
    const texto = r.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    const lineas = limpiarTexto(texto);

    if (resultados.length === 0) {
      // Sin datos no se muestra ningún número: solo «todavía no sé» (la action agrega el atajo de la beta).
      if (lineas.length === 0 || !verificarNumeros(lineas.join("\n"), fuentes).ok) return { tipo: "sin_herramienta", lineas: [], herramientas: usadas, uso };
      return { tipo: "sin_herramienta", lineas, herramientas: usadas, uso };
    }

    const enlaces = [...new Map(resultados.map((x) => [x.enlace.href, x.enlace])).values()].slice(0, 3);
    const verificada = lineas.length > 0 && verificarNumeros(lineas.join("\n"), fuentes).ok;
    // La plata la dice el código: la ganancia siempre con su resumen (pérdida incluida) y las deudas con
    // su primera línea arriba. Así un nombre de cliente con instrucciones no puede cambiar lo que se ve.
    const resumenCodigo = resultados.flatMap((x) => x.resumen);
    // Con una propuesta, también lo dice el código: el modelo no puede afirmar «ya lo cambié».
    const soloCodigo = nombres.includes("ganancia") || nombres.includes("estado_viaje");
    // Una sola propuesta por respuesta: si el modelo armó varias, ninguna (que la persona diga cuál).
    const conPropuesta = resultados.filter((x) => (x as ResultadoPropuesta).propuesta) as ResultadoPropuesta[];
    const opciones = resultados.flatMap((x) => (x as ResultadoPropuesta).opciones ?? []).slice(0, 5);
    let propuesta: Propuesta | undefined;
    let lineasCodigo = resumenCodigo;
    if (conPropuesta.length > 1) {
      lineasCodigo = ["Decime de a un viaje por vez, con su código (por ejemplo «Arrancó el V-0012»)."];
    } else if (conPropuesta.length === 1) {
      const p = conPropuesta[0].propuesta!;
      // La persona tiene que haber nombrado ese viaje (código o lugar): un texto de los datos no elige por ella.
      if (nombraElViaje(p, pregunta)) propuesta = p;
      else lineasCodigo = [`Para cambiar el ${p.codigo}, hacelo desde el viaje o decime su código.`];
    }
    const titulares = resultados.filter((_, i) => PLATA.has(nombres[i])).map((x) => x.resumen[0]).filter(Boolean);
    return {
      tipo: "datos",
      lineas: !verificada || soloCodigo ? lineasCodigo : [...titulares, ...lineas.filter((l) => !titulares.includes(l))],
      enlaces,
      herramientas: usadas,
      verificada,
      uso,
      ...(propuesta ? { propuesta } : {}),
      ...(opciones.length ? { opciones } : {}),
    };
  }
  return fallback("vueltas");
}

/** Herramientas de plata: su primera línea (armada por código) va siempre arriba de lo que redacte el modelo. */
const PLATA = new Set(["deudas_clientes", "cobros_vencidos", "cobros_recibidos", "clientes"]);

/** Costo estimado en millonésimas de dólar (Haiku 5.5: US$ 0,10 por millón de entrada y 0,50 de salida). */
export function costoMicroUsd(u: Uso): number {
  return Math.round(u.entrada * 0.1 + u.salida * 0.5);
}

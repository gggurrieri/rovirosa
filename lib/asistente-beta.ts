/**
 * Asistente beta (migración 20261228000000_asistente_beta): para saber qué le preguntaría el dueño a
 * TrakRoad. No contesta con datos (ni reales ni de ejemplo): si reconoce el tema, ofrece un atajo a la
 * pantalla real; si no, avisa que todavía no sabe. La pregunta se guarda para aprender.
 */
import { esOrden } from "./asistente-ordenes";
import { corregir } from "./asistente-ortografia";
import { normalizar, responder, type Respuesta } from "./asistente-prototipo";

export const MAX_PREGUNTA = 300;

export const SALUDO_BETA = "¡Hola! Estoy aprendiendo qué necesitás. Preguntame lo que quieras de tus viajes, cobros o gastos.";
/** Lo esencial del aviso, siempre visible; el detalle queda a un toque (Ley 25.326, art. 6). */
export const AVISO_CORTO_BETA = "Guardamos lo que escribís 90 días para mejorar TrakRoad.";
export const AVISO_BETA =
  "Guardamos lo que escribís: lo lee solo el equipo de TrakRoad, para mejorarla, y se borra a los 90 días. Si querés que lo borremos antes, avisanos. Si dictás, la voz la procesa tu celular.";

/** Con IA: la pregunta y los datos que hacen falta viajan a Anthropic para responder (Ley 25.326: se avisa). */
export const SALUDO_IA = "¡Hola! Preguntame por tus cobros, viajes, gastos, resultados, clientes o unidades. Te respondo con tus datos.";
export const AVISO_CORTO_IA = "Tu pregunta se procesa con IA de Anthropic (Estados Unidos) y se guarda 90 días.";
export const AVISO_IA =
  "Para responderte, tu pregunta y los datos que hacen falta se procesan con Claude, de Anthropic (Estados Unidos). Además guardamos lo que escribís: lo lee solo el equipo de TrakRoad, para mejorarlo, y se borra a los 90 días. Si dictás, la voz la procesa tu celular.";

type Atajo = { texto: string; href: string };

/** Cada tipo de pregunta que ya reconocemos, a la pantalla real donde se ve. */
const ATAJOS: [RegExp, Atajo][] = [
  [/^(ultimoPago|clienteDeuda)$/, { texto: "Ver clientes", href: "/clientes" }],
  [/^(deuda|perezAutos|perezHnos|ambiguo|cobros|viajeCobrado)$/, { texto: "Ver cobros", href: "/cobros" }],
  [/^cliente(Nuevo|Nombre|WhatsApp)$/, { texto: "Cargar un cliente", href: "/clientes/nuevo" }],
  [/^(orden[A-Z]\w*|reserva|amarok\w*|mosquito\w*)$/, { texto: "Cargar un viaje", href: "/viajes/nuevo" }],
  [/^(ocupada|bloqueo)$/, { texto: "Ver calendario", href: "/calendario" }],
  [/^(viajes|retira)$/, { texto: "Ver viajes", href: "/viajes" }],
  [/^(combustible|pagoChofer)$/, { texto: "Ver gastos", href: "/gastos" }],
  [/^mantenimiento$/, { texto: "Ver mantenimiento", href: "/mantenimiento" }],
  [/^ganancia$/, { texto: "Ver métricas", href: "/metricas" }],
];

export const atajoDe = (clave: string): Atajo | undefined => ATAJOS.find(([r]) => r.test(clave))?.[1];

/** La respuesta de la beta: nunca un número ni un dato, solo a dónde ir (o que todavía no sabe). */
export function responderBeta(pregunta: string): Respuesta {
  // Un pedido de viaje («agendá un viaje a…») va a cargar el viaje. El prototipo, en cambio, simula
  // que la Amarok está ocupada para mostrar las alternativas.
  const clave = esOrden(corregir(normalizar(pregunta)), pregunta) ? "ordenViaje" : responder(pregunta).clave;
  const atajo = atajoDe(clave);
  if (atajo) {
    return { clave, resumen: ["Todavía estoy aprendiendo a contestar esto.", "Por ahora lo ves acá:"], enlace: atajo };
  }
  return {
    clave,
    resumen:
      clave === "fueraDeTema"
        ? ["Eso no lo sé: solo sé de tus viajes, cobros y gastos.", "Anoté tu pregunta igual."]
        : ["Todavía no sé contestar eso.", "Anoté tu pregunta para aprender qué necesitás."],
  };
}

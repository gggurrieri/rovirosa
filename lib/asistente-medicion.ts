/**
 * Medición del asistente (migración 20261227000000_consultas_asistente): se guarda el tipo de
 * respuesta, cómo se preguntó y en qué pantalla. Nunca el texto de la pregunta (Ley 25.326).
 */

export type Via = "escrito" | "sugerencia" | "dictado";

/** La pantalla sin ids ni datos: /viajes/1cef…/entregar → /viajes/[id]/entregar. */
export function pantallaSinIds(ruta: string): string {
  const camino = (ruta.split(/[?#]/)[0] || "/").toLowerCase();
  const partes = camino
    .split("/")
    .filter(Boolean)
    .map((p) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(p) || /\d/.test(p) || !/^[a-z-]+$/.test(p) ? "[id]" : p));
  return `/${partes.join("/")}`.slice(0, 80);
}


export type ResumenAsistenteCrudo = {
  dias: number;
  total: number;
  personas: number;
  no_se: number;
  votos_si: number;
  votos_no: number;
  por_clave: { clave: string; n: number; si: number; no: number }[];
  por_via: Partial<Record<Via, number>>;
  por_ruta: { ruta: string; n: number }[];
};

/** Cada tipo de respuesta del prototipo, agrupado por lo que la persona quería resolver. */
const TEMAS: [string, RegExp][] = [
  ["Deudas y cobros", /^(deuda|perezAutos|perezHnos|ambiguo|clienteDeuda|ultimoPago|cobros|viajeCobrado)$/],
  ["Agenda y viajes", /^(viajes|ocupada|orden[A-Z]\w*|reserva|amarok\w*|mosquito\w*|bloqueo|retira)$/],
  ["Crear un cliente", /^cliente(Nuevo|Nombre|WhatsApp)$/],
  ["Gastos y ganancia", /^(combustible|mantenimiento|ganancia|pagoChofer)$/],
  ["Fuera de tema", /^fueraDeTema$/],
  ["No la entendió", /^noSe$/],
];
export const temaDe = (clave: string) => TEMAS.find(([, r]) => r.test(clave))?.[0] ?? "Otras";

export type ResumenAsistente = {
  dias: number;
  total: number;
  personas: number;
  /** % de respuestas «no sé» (entero), null sin consultas. */
  pctNoSe: number | null;
  /** % de votos «sí» sobre los votos, null sin votos. */
  pctSirvio: number | null;
  votos: number;
  temas: { tema: string; n: number; si: number; no: number }[];
  vias: { via: string; n: number }[];
  pantallas: { ruta: string; n: number }[];
};

const VIA: Record<Via, string> = { escrito: "Escrito", sugerencia: "Tocó una sugerencia", dictado: "Dictado (voz)" };
const pct = (a: number, b: number) => (b > 0 ? Math.round((a * 100) / b) : null);

export function resumirAsistente(r: ResumenAsistenteCrudo): ResumenAsistente {
  const temas = new Map<string, { tema: string; n: number; si: number; no: number }>();
  for (const c of r.por_clave) {
    const tema = temaDe(c.clave);
    const t = temas.get(tema) ?? { tema, n: 0, si: 0, no: 0 };
    temas.set(tema, { tema, n: t.n + c.n, si: t.si + c.si, no: t.no + c.no });
  }
  const votos = r.votos_si + r.votos_no;
  return {
    dias: r.dias,
    total: r.total,
    personas: r.personas,
    pctNoSe: pct(r.no_se, r.total),
    pctSirvio: pct(r.votos_si, votos),
    votos,
    temas: [...temas.values()].sort((a, b) => b.n - a.n || a.tema.localeCompare(b.tema, "es")),
    vias: (Object.keys(VIA) as Via[]).map((v) => ({ via: VIA[v], n: r.por_via[v] ?? 0 })).filter((v) => v.n > 0),
    pantallas: r.por_ruta,
  };
}

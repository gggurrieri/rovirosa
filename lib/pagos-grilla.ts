// Todos los pagos: filtros que viven en la URL, total cobrado, «aplicado a» y exportación a CSV
// para el Excel en español. Funciones puras; la búsqueda la hace la base (RLS separa empresas).

import { armarCSV, monto } from "./csv";
import { codigoViaje, formatearFecha, formatearPlata, type Moneda } from "./formato";
import type { MedioPago } from "./recibos";
import type { Montos } from "./tablero";

export const MEDIOS: { valor: MedioPago; texto: string }[] = [
  { valor: "transferencia", texto: "Transferencia" },
  { valor: "efectivo", texto: "Efectivo" },
  { valor: "cheque", texto: "Cheque" },
  { valor: "otro", texto: "Otro" },
];
export const NOMBRE_MEDIO: Record<string, string> = Object.fromEntries(MEDIOS.map((m) => [m.valor, m.texto]));

export type FiltrosPagos = {
  cliente: string | null;
  desde: string | null;
  hasta: string | null;
  medio: MedioPago | null;
  /** Mostrar también los pagos anulados (por defecto no: confunden al sumar). */
  anulados: boolean;
  pagina: number;
  /** Si "desde" venía después de "hasta" y se dieron vuelta (para avisarlo). */
  fechasInvertidas: boolean;
};

export const FILTROS_PAGOS_VACIOS: FiltrosPagos = {
  cliente: null,
  desde: null,
  hasta: null,
  medio: null,
  anulados: false,
  pagina: 1,
  fechasInvertidas: false,
};

/** Lo mínimo de un pago que muestran la lista, la grilla y el CSV. */
export type FilaPagoGrilla = {
  id: string;
  fecha: string;
  cliente_nombre: string;
  monto_centavos: number;
  moneda: Moneda;
  medio: string;
  titular: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
  a_favor_centavos: number;
  comprobante_path: string | null;
  aplicaciones: { viaje_numero: number; cliente_nombre: string; monto_centavos: number; desaplicado: boolean }[];
};

type Parametros = Record<string, string | string[] | undefined> | URLSearchParams;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MAXIMA_PAGINA = 10_000;

/** «2026-13-45» tiene la forma pero no existe: la base fallaría, así que se ignora. */
function fechaReal(texto: string): string | null {
  if (!FECHA.test(texto)) return null;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto ? texto : null;
}
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uno(params: Parametros, clave: string): string {
  if (params instanceof URLSearchParams) return params.get(clave) ?? "";
  const v = params[clave];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/** Lee los filtros de la URL. Lo inválido se ignora (nunca rompe la pantalla). */
export function filtrosPagosDesdeURL(params: Parametros): FiltrosPagos {
  let desde = fechaReal(uno(params, "desde"));
  let hasta = fechaReal(uno(params, "hasta"));
  let fechasInvertidas = false;
  if (desde && hasta && desde > hasta) {
    [desde, hasta] = [hasta, desde];
    fechasInvertidas = true;
  }
  const medio = uno(params, "medio");
  const pagina = Number.parseInt(uno(params, "pagina"), 10);
  return {
    cliente: ID.test(uno(params, "cliente")) ? uno(params, "cliente") : null,
    desde,
    hasta,
    medio: MEDIOS.some((m) => m.valor === medio) ? (medio as MedioPago) : null,
    anulados: uno(params, "anulados") === "1",
    pagina: Number.isInteger(pagina) && pagina > 1 ? Math.min(pagina, MAXIMA_PAGINA) : 1,
    fechasInvertidas,
  };
}

/** Escribe los filtros en la URL, sin los valores por defecto (links cortos). */
export function filtrosPagosAURL(f: FiltrosPagos, cambios: Partial<FiltrosPagos> = {}): string {
  const g = { ...f, ...cambios };
  const p = new URLSearchParams();
  if (g.cliente) p.set("cliente", g.cliente);
  if (g.desde) p.set("desde", g.desde);
  if (g.hasta) p.set("hasta", g.hasta);
  if (g.medio) p.set("medio", g.medio);
  if (g.anulados) p.set("anulados", "1");
  if (g.pagina > 1) p.set("pagina", String(g.pagina));
  return p.toString();
}

/** Total cobrado por moneda. Los anulados no suman. */
export function totalPagos(filas: Pick<FilaPagoGrilla, "monto_centavos" | "moneda" | "anulado_en">[]): Montos {
  const total: Montos = {};
  for (const f of filas) {
    if (f.anulado_en !== null) continue;
    total[f.moneda] = (total[f.moneda] ?? 0) + f.monto_centavos;
  }
  return total;
}

/** «V-0012 · V-0015 · a favor $ 200.000»: a qué viajes se aplicó (sin los desaplicados) y lo que sobró. */
export function aplicadoA(p: FilaPagoGrilla): string {
  const partes = p.aplicaciones.filter((a) => !a.desaplicado).map((a) => codigoViaje(a.viaje_numero));
  if (p.a_favor_centavos > 0) partes.push(`a favor ${formatearPlata(p.a_favor_centavos, p.moneda)}`);
  return partes.join(" · ");
}

const ENCABEZADO = [
  "Fecha", "Cliente", "Monto $", "Monto US$", "Medio", "Titular", "Aplicado a",
  "A favor $", "A favor US$", "Comprobante", "Estado", "Motivo de anulación",
];

/** CSV para Excel en español: BOM, separador ";", coma decimal y fechas argentinas. */
export function csvPagos(filas: FilaPagoGrilla[]): string {
  return armarCSV(
    ENCABEZADO,
    filas.map((p) => {
      const pesos = p.moneda === "ARS";
      return [
        formatearFecha(p.fecha),
        p.cliente_nombre,
        pesos ? monto(p.monto_centavos) : null,
        pesos ? null : monto(p.monto_centavos),
        NOMBRE_MEDIO[p.medio] ?? p.medio,
        p.titular,
        p.anulado_en === null ? p.aplicaciones.filter((a) => !a.desaplicado).map((a) => codigoViaje(a.viaje_numero)).join(" ") : null,
        pesos ? monto(p.a_favor_centavos) : null,
        pesos ? null : monto(p.a_favor_centavos),
        p.comprobante_path !== null,
        p.anulado_en === null ? "Vigente" : "Anulado",
        p.anulado_motivo,
      ];
    }),
  );
}

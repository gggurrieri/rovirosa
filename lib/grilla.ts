// Grilla de viajes: filtros que viven en la URL, orden permitido y exportación
// a CSV para el Excel en español. Funciones puras; la búsqueda la hace la base.

import { celda, montoExcel } from "./csv";
import { codigoViaje, formatearFecha } from "./formato";
import { ESTADOS_PENDIENTES } from "./identificacion-auto";
import { type EstadoViaje, NOMBRE_ESTADO } from "./viajes";

export const ESTADOS_VIAJE = Object.keys(NOMBRE_ESTADO) as EstadoViaje[];
export const ORDENES = ["numero", "fecha_salida", "ruta", "unidad", "autos", "estado", "facturado", "saldo"] as const;
export type Orden = (typeof ORDENES)[number];
export type Cobro = "con_saldo" | "vencidos" | "pagados";
export type Falta = "identificacion" | "constancia";
const FALTAS: Falta[] = ["identificacion", "constancia"];
const COBROS: Cobro[] = ["con_saldo", "vencidos", "pagados"];

export type FiltrosViajes = {
  estados: EstadoViaje[];
  cobro: Cobro | null;
  desde: string | null;
  hasta: string | null;
  unidad: string | null;
  cliente: string | null;
  texto: string;
  orden: Orden;
  dir: "asc" | "desc";
  pagina: number;
  /**
   * «Falta patente o chasis»: solo los viajes con autos por entregar sin identificar.
   * «Constancia sin mandar» (aviso de Inicio): solo los viajes con constancias que el cliente no tiene.
   */
  falta: Falta | null;
  /** Si "desde" venía después de "hasta" y se dieron vuelta (para avisarlo). */
  fechasInvertidas: boolean;
};

export const FILTROS_VACIOS: FiltrosViajes = {
  estados: [],
  cobro: null,
  desde: null,
  hasta: null,
  unidad: null,
  cliente: null,
  texto: "",
  orden: "fecha_salida",
  dir: "desc",
  pagina: 1,
  falta: null,
  fechasInvertidas: false,
};

type Parametros = Record<string, string | string[] | undefined> | URLSearchParams;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function todos(params: Parametros, clave: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(clave);
  const v = params[clave];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}
const uno = (params: Parametros, clave: string) => todos(params, clave)[0] ?? "";

/** Lee los filtros de la URL. Lo inválido se ignora (nunca rompe la pantalla). */
export function filtrosDesdeURL(params: Parametros): FiltrosViajes {
  const estados = todos(params, "estado").filter((e): e is EstadoViaje => (ESTADOS_VIAJE as string[]).includes(e));
  const cobro = uno(params, "cobro");
  let desde = FECHA.test(uno(params, "desde")) ? uno(params, "desde") : null;
  let hasta = FECHA.test(uno(params, "hasta")) ? uno(params, "hasta") : null;
  let fechasInvertidas = false;
  if (desde && hasta && desde > hasta) {
    [desde, hasta] = [hasta, desde];
    fechasInvertidas = true;
  }
  const orden = uno(params, "orden");
  const pagina = Number.parseInt(uno(params, "pagina"), 10);

  return {
    estados: [...new Set(estados)],
    cobro: (COBROS as string[]).includes(cobro) ? (cobro as Cobro) : null,
    desde,
    hasta,
    unidad: ID.test(uno(params, "unidad")) ? uno(params, "unidad") : null,
    cliente: ID.test(uno(params, "cliente")) ? uno(params, "cliente") : null,
    texto: uno(params, "q").trim().slice(0, 100),
    orden: (ORDENES as readonly string[]).includes(orden) ? (orden as Orden) : FILTROS_VACIOS.orden,
    dir: uno(params, "dir") === "asc" ? "asc" : "desc",
    pagina: Number.isInteger(pagina) && pagina > 1 ? pagina : 1,
    falta: (FALTAS as string[]).includes(uno(params, "falta")) ? (uno(params, "falta") as Falta) : null,
    fechasInvertidas,
  };
}

/** Escribe los filtros en la URL, sin los valores por defecto (links cortos). */
export function filtrosAURL(f: FiltrosViajes, cambios: Partial<FiltrosViajes> = {}): string {
  const g = { ...f, ...cambios };
  const p = new URLSearchParams();
  for (const e of g.estados) p.append("estado", e);
  if (g.cobro) p.set("cobro", g.cobro);
  if (g.desde) p.set("desde", g.desde);
  if (g.hasta) p.set("hasta", g.hasta);
  if (g.unidad) p.set("unidad", g.unidad);
  if (g.cliente) p.set("cliente", g.cliente);
  if (g.texto) p.set("q", g.texto);
  if (g.falta) p.set("falta", g.falta);
  if (g.orden !== FILTROS_VACIOS.orden) p.set("orden", g.orden);
  if (g.dir !== FILTROS_VACIOS.dir) p.set("dir", g.dir);
  if (g.pagina > 1) p.set("pagina", String(g.pagina));
  return p.toString();
}

/** Con «Falta patente o chasis» se traen todos (la página se arma en filtrarSinIdentificar). */
export const MAXIMO_SIN_IDENTIFICAR = 5000;

/**
 * Lo que recibe buscar_viajes() en la base. Con «Falta patente o chasis» o «Constancia sin mandar»
 * se piden todos los viajes (sin paginar) y después se filtran. Para la patente, si no se eligió
 * estado, solo los que todavía no terminaron; las constancias son de viajes ya entregados o cerrados.
 */
export function aParametrosBusqueda(f: FiltrosViajes, porPagina: number) {
  const todos = f.falta !== null;
  return {
    estados: f.falta === "identificacion" && f.estados.length === 0 ? ([...ESTADOS_PENDIENTES] as EstadoViaje[]) : f.estados,
    cobro: f.cobro,
    desde: f.desde,
    hasta: f.hasta,
    unidad: f.unidad,
    cliente: f.cliente,
    texto: f.texto,
    orden: f.orden,
    dir: f.dir,
    pagina: todos ? 1 : f.pagina,
    por_pagina: todos ? MAXIMO_SIN_IDENTIFICAR : porPagina,
  };
}

// -----------------------------------------------------------------------------
// Filas y exportación
// -----------------------------------------------------------------------------

export type CobroViaje = "pendiente" | "parcial" | "pagado" | "vencido" | "cancelado" | "sin_autos";

export type FilaGrilla = {
  id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: EstadoViaje;
  cobro: CobroViaje;
  unidad: string | null;
  chofer: string | null;
  autos: number;
  entregados: number;
  clientes: string | null;
  facturado_ars: number;
  saldo_ars: number;
  facturado_usd: number;
  saldo_usd: number;
  /** Autos por entregar sin patente ni chasis (0 si no hay o no se sabe). */
  sin_identificar: number;
};

type Totales = { facturado_ars: number; saldo_ars: number; facturado_usd: number; saldo_usd: number };

/**
 * «Falta patente o chasis»: de todos los viajes que trajo la base, los que tienen autos sin
 * identificar (sinIdentificar: viaje_id → autos). Recalcula total y totales (centavos) y pagina acá.
 */
export function filtrarSinIdentificar(
  filas: FilaGrilla[],
  sinIdentificar: Map<string, number>,
  pagina: number,
  porPagina: number,
): { total: number; totales: Totales; filas: FilaGrilla[] } {
  const con = filas.filter((f) => (sinIdentificar.get(f.id) ?? 0) > 0).map((f) => ({ ...f, sin_identificar: sinIdentificar.get(f.id) ?? 0 }));
  return paginarConTotales(con, pagina, porPagina);
}

/** Total, totales (centavos) y la página pedida de unas filas ya filtradas. */
function paginarConTotales(con: FilaGrilla[], pagina: number, porPagina: number): { total: number; totales: Totales; filas: FilaGrilla[] } {
  const totales = con.reduce(
    (t, f) => ({
      facturado_ars: t.facturado_ars + f.facturado_ars,
      saldo_ars: t.saldo_ars + f.saldo_ars,
      facturado_usd: t.facturado_usd + f.facturado_usd,
      saldo_usd: t.saldo_usd + f.saldo_usd,
    }),
    { facturado_ars: 0, saldo_ars: 0, facturado_usd: 0, saldo_usd: 0 },
  );
  return { total: con.length, totales, filas: con.slice((pagina - 1) * porPagina, pagina * porPagina) };
}

/**
 * «Constancia sin mandar»: de todos los viajes que trajo la base, los que tienen constancias que el
 * cliente todavía no tiene (conConstancias: viaje_id → cuántas). Recalcula total y totales y pagina.
 */
export function filtrarConstanciasSinMandar(
  filas: FilaGrilla[],
  conConstancias: Map<string, number>,
  pagina: number,
  porPagina: number,
): { total: number; totales: Totales; filas: FilaGrilla[] } {
  return paginarConTotales(filas.filter((f) => (conConstancias.get(f.id) ?? 0) > 0), pagina, porPagina);
}

export const NOMBRE_COBRO: Record<CobroViaje, string> = {
  pendiente: "Pendiente",
  parcial: "Parcial",
  pagado: "Pagado",
  vencido: "Vencido",
  cancelado: "Cancelado",
  sin_autos: "Sin autos",
};

const ENCABEZADO = [
  "Código", "Salida", "Origen", "Destino", "Unidad", "Chofer", "Autos", "Clientes",
  "Estado", "Cobro", "Facturado $", "Saldo $", "Facturado US$", "Saldo US$",
];

/** CSV para Excel en español: BOM, separador ";", coma decimal y fechas argentinas. */
export function aCSV(filas: FilaGrilla[]): string {
  const lineas = [ENCABEZADO.join(";")];
  for (const f of filas) {
    lineas.push(
      [
        celda(codigoViaje(f.numero)),
        celda(formatearFecha(f.fecha_salida)),
        celda(f.origen),
        celda(f.destino),
        celda(f.unidad),
        celda(f.chofer),
        celda(f.autos),
        celda(f.clientes),
        celda(NOMBRE_ESTADO[f.estado]),
        celda(NOMBRE_COBRO[f.cobro]),
        montoExcel(f.facturado_ars),
        montoExcel(f.saldo_ars),
        montoExcel(f.facturado_usd),
        montoExcel(f.saldo_usd),
      ].join(";"),
    );
  }
  return `﻿${lineas.join("\r\n")}`;
}

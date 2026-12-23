import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estadoFuncion, FUNCIONES, type FuncionCatalogo, esFuncion, linkChoferUtil } from "./funciones";

describe("funciones", () => {
  it("la lista de TypeScript es la misma que el catálogo de la base", () => {
    // El catálogo arrancó en 20261228 y cada funcionalidad nueva se suma en su propia migración.
    const sql = ["20261228000000_funciones.sql", "20270105000000_notificaciones.sql", "20270107000000_tour.sql", "20270108000000_primeros_pasos.sql", "20270122000000_proximas_salidas.sql"].map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    const enBase = [...sql.matchAll(/^\s+\('([a-z_]+)', '/gm)].map((m) => m[1]);
    expect(enBase).toEqual([...FUNCIONES]);
  });

  it("reconoce las claves", () => {
    expect(esFuncion("gastos")).toBe(true);
    expect(esFuncion("otra")).toBe(false);
  });

  it("el link del chofer sirve con entrega con firma o con gastos", () => {
    expect(linkChoferUtil(new Set(["constancia"]))).toBe(true);
    expect(linkChoferUtil(new Set(["gastos"]))).toBe(true);
    expect(linkChoferUtil(new Set(["mantenimiento"]))).toBe(false);
  });
});

describe("estadoFuncion", () => {
  const gastos: FuncionCatalogo = { clave: "gastos", nombre: "Gastos de viaje", descripcion: "", por_defecto: true, depende_de: null, apagada_global: false };
  const combustible: FuncionCatalogo = { ...gastos, clave: "combustible", nombre: "Combustible", depende_de: "gastos" };
  const beta: FuncionCatalogo = { ...gastos, clave: "asistente_beta", nombre: "Asistente beta", por_defecto: false };
  const catalogo = [gastos, combustible, beta];
  const empresa = (activas: string[], elegidas: Record<string, boolean> = {}) => ({ id: "e", nombre: "E", es_prueba: false, activas, elegidas });

  it("por defecto: prendida y no elegida", () => {
    expect(estadoFuncion(gastos, empresa(["gastos"]), catalogo)).toEqual({ activa: true, propia: true, elegida: false, motivo: null });
    expect(estadoFuncion(beta, empresa([]), catalogo)).toEqual({ activa: false, propia: false, elegida: false, motivo: "Apagada" });
  });

  it("elegida para la empresa", () => {
    expect(estadoFuncion(gastos, empresa([], { gastos: false }), catalogo)).toMatchObject({ propia: false, elegida: true, motivo: "Apagada" });
    expect(estadoFuncion(beta, empresa(["asistente_beta"], { asistente_beta: true }), catalogo)).toMatchObject({ activa: true, propia: true, elegida: true });
  });

  it("apagada por la que depende o por el interruptor general", () => {
    expect(estadoFuncion(combustible, empresa([], { gastos: false }), catalogo).motivo).toBe("Apagada porque «Gastos de viaje» está apagada");
    expect(estadoFuncion({ ...gastos, apagada_global: true }, empresa([]), catalogo).motivo).toBe("Apagada para todas las empresas");
  });
});

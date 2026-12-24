import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const llamadas: string[] = [];
const registrar =
  (nombre: string, valor: unknown) =>
  async () => {
    llamadas.push(nombre);
    return valor;
  };
vi.mock("../datos-cobros", () => ({
  obtenerSaldosClientes: registrar("obtenerSaldosClientes", [{ cliente_id: "c1", nombre: "Juan Pérez", deuda: { ARS: 100 }, vencido: {}, autos: 1 }]),
  buscarPagos: registrar("buscarPagos", { filas: [], total: 0, totales: {} }),
}));
vi.mock("../datos-cobranza", () => ({ obtenerCobranza: registrar("obtenerCobranza", []) }));
vi.mock("../datos-buscar", () => ({
  buscarAutos: registrar("buscarAutos", { ok: true, autos: [], hayMas: false }),
  buscarViajesPorCodigo: registrar("buscarViajesPorCodigo", { ok: true, viajes: [{ id: "v1" }] }),
}));
vi.mock("../datos-calendario", () => ({ obtenerAgenda: registrar("obtenerAgenda", { unidades: [], choferes: [], viajes: [], bloqueos: [] }) }));
vi.mock("../datos-costos-fijos", () => ({ leerCostosFijos: registrar("leerCostosFijos", []) }));
vi.mock("../datos-ganancia", () => ({
  ajustesGanancia: registrar("ajustesGanancia", { cotizacionUsd: null }),
  gananciaDeViajes: registrar("gananciaDeViajes", []),
  mantenimientosDelPeriodo: registrar("mantenimientosDelPeriodo", []),
}));
vi.mock("../datos-gastos", () => ({ leerGastos: registrar("leerGastos", []) }));
vi.mock("../datos-hoy", () => ({ obtenerResultados: registrar("obtenerResultados", { viajes: 0, facturado: {}, cobrado: {}, recuperado: {} }) }));
vi.mock("../datos-pedidos", () => ({
  salidasVistaCliente: registrar("salidasVistaCliente", []),
  lugaresDeViaje: registrar("lugaresDeViaje", null),
  pedidosDeLugar: registrar("pedidosDeLugar", []),
}));

const { correrHerramienta, herramientasPara } = await import("./herramientas");
import type { Funcion } from "../funciones";

const ctx = (o: { rol?: "dueno" | "administrativo"; veGanancia?: boolean; funciones?: Funcion[] } = {}) => ({
  rol: o.rol ?? "dueno",
  veGanancia: o.veGanancia ?? true,
  funciones: new Set<Funcion>(o.funciones ?? ["ganancia", "gastos", "proximas_salidas"]),
  ahora: new Date("2026-12-23T18:00:00Z"),
});
const nombres = (c: ReturnType<typeof ctx>) => herramientasPara(c).map((t) => t.name);

beforeEach(() => {
  llamadas.length = 0;
});

describe("herramientas del asistente", () => {
  it("el dueño con todo prendido ve todas, en un orden fijo", () => {
    expect(nombres(ctx())).toEqual([
      "deudas_clientes",
      "cobros_vencidos",
      "cobros_recibidos",
      "proximos_viajes",
      "lugares_libres",
      "buscar_auto",
      "resultados_mes",
      "ganancia",
      "gastos_periodo",
    ]);
  });

  it("sin permiso de ganancia (oficina con el interruptor apagado) ni siquiera se le ofrece", async () => {
    expect(nombres(ctx({ rol: "administrativo", veGanancia: false }))).not.toContain("ganancia");
    // Y si el modelo la pide igual, no corre
    expect(await correrHerramienta("ganancia", { periodo: "este_mes" }, ctx({ rol: "administrativo", veGanancia: false }))).toEqual({
      ok: false,
      error: "Esa herramienta no está disponible.",
    });
    expect(llamadas).toEqual([]);
  });

  it("las funcionalidades apagadas en la empresa sacan sus herramientas", () => {
    const n = nombres(ctx({ funciones: [] }));
    expect(n).not.toContain("ganancia");
    expect(n).not.toContain("gastos_periodo");
    expect(n).not.toContain("lugares_libres");
  });

  it("ninguna recibe empresa, usuario ni ids: todo sale de la sesión", () => {
    for (const t of herramientasPara(ctx())) {
      const props = Object.keys((t.input_schema as { properties: object }).properties);
      expect(props.filter((p) => /empresa|usuario|user|_id$|^id$/.test(p))).toEqual([]);
      expect(t.input_schema).toMatchObject({ additionalProperties: false });
    }
  });

  it("rechaza herramientas desconocidas y entradas inválidas sin consultar nada", async () => {
    expect((await correrHerramienta("borrar_todo", {}, ctx())).ok).toBe(false);
    expect((await correrHerramienta("proximos_viajes", { periodo: "el_año_que_viene" }, ctx())).ok).toBe(false);
    expect((await correrHerramienta("deudas_clientes", { cliente: "x", empresa_id: "otra" }, ctx())).ok).toBe(false);
    expect((await correrHerramienta("buscar_auto", { texto: "A" }, ctx())).ok).toBe(false);
    expect(llamadas).toEqual([]);
  });

  it("corre con la misma consulta que la pantalla", async () => {
    const r = await correrHerramienta("deudas_clientes", {}, ctx());
    expect(r.ok).toBe(true);
    expect(llamadas).toEqual(["obtenerSaldosClientes"]);
  });

  it("un error de la base no le muestra detalles técnicos al modelo", async () => {
    const cobros = await import("../datos-cobros");
    vi.spyOn(cobros, "obtenerSaldosClientes").mockRejectedValueOnce(new Error('relation "v_items_saldo": permission denied (postgres)'));
    expect(await correrHerramienta("deudas_clientes", {}, ctx())).toEqual({ ok: false, error: "No pude leer esos datos." });
  });

  it("el archivo solo lee con las funciones de las pantallas: nada de SQL, RPC ni escrituras directas", () => {
    const fuente = readFileSync(new URL("./herramientas.ts", import.meta.url), "utf8");
    expect(fuente).not.toMatch(/\.rpc\(|\.from\(|\.insert\(|\.update\(|\.delete\(|crearCliente|servicio/);
    const modulos = [...fuente.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    const permitidos = /^(server-only|zod|@anthropic-ai\/sdk|\.\.\/(datos-(cobros|cobranza|buscar|calendario|costos-fijos|ganancia|gastos|hoy|pedidos)|costos-fijos|funciones|ganancia|metricas)|\.\/(periodos|resumenes))$/;
    expect(modulos.filter((m) => !permitidos.test(m))).toEqual([]);
  });
});

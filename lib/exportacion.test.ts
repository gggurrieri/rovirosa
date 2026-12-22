import { describe, expect, it, vi } from "vitest";

vi.mock("./supabase/server", () => ({ crearClienteServidor: vi.fn() }));
import { leerCompleto } from "./datos-exportacion";
import { archivosExportacion, type DatosExportacion, fechaHora, nombreZip } from "./exportacion";

const vacio: DatosExportacion = {
  empresa: { nombre: "Rovirosa (demo)", dias_vencimiento: 30 },
  viajes: [], items: [], saldos: [], clientes: [], vehiculos: [], pagos: [], aplicaciones: [], recordatorios: [],
  constancias: [], constanciaItems: [], choferes: [], unidades: [], tarifas: [], tarifasConsumo: [], bloqueos: [], gastos: [], usuarios: [], auditoria: [],
};

const datos: DatosExportacion = {
  ...vacio,
  usuarios: [{ user_id: "u1", nombre: "Rodrigo", rol: "dueno", activo: true, creado_en: "2026-11-01T12:00:00Z" }],
  clientes: [{ id: "c1", nombre: "=Concesionaria Norte", whatsapp: "+5491100000000" }],
  unidades: [{ id: "un1", nombre: "Mosquito 1" }],
  choferes: [{ id: "ch1", nombre: "Carlos" }],
  viajes: [{ id: "v1", numero: 12, numero_anterior: 187, fecha_salida: "2026-11-21", origen: "Buenos Aires", destino: "Mar del Plata", unidad_id: "un1", chofer_id: "ch1", estado: "en_viaje", creado_por: "u1", creado_en: "2026-11-20T03:30:00Z" }],
  items: [{ id: "i1", viaje_id: "v1", cliente_id: "c1", moneda: "ARS", precio_centavos: 60000000, fecha_entrega: null }],
  saldos: [{ id: "i1", viaje_numero: 12, vehiculo: "Porsche 911", cobrado_centavos: 10000050, saldo_centavos: 49999950, estado_cobro: "parcial", vencido: false }],
  pagos: [{ id: "p1", cliente_id: "c1", fecha: "2026-11-22", moneda: "ARS", monto_centavos: 10000050, comprobante_path: "x/y.pdf", creado_por: "u1" }],
  aplicaciones: [{ pago_id: "p1", item_id: "i1", monto_centavos: 10000050, creado_en: "2026-11-22T15:00:00Z" }],
  constancias: [{ id: "k1", numero: 7, viaje_numero: 12, cliente: "Concesionaria Norte", receptor_nombre: "Ana Gómez", receptor_dni: "27888999", entregado_en: "2026-11-23T02:10:00Z", cargada_por: "Chofer (link)" }],
  constanciaItems: [{ constancia_id: "k1", item_id: "i1", anulado: false }],
  tarifasConsumo: [{ tarifa_id: "t-x", unidad_id: "un1", litros_esperados: "123.5" }],
  auditoria: [{ id: 1, en: "2026-11-20T03:30:00Z", tabla: "viajes", accion: "INSERT", usuario: "Rodrigo", despues: { numero: 12 } }],
};

const csv = (nombre: string) => {
  const a = archivosExportacion(datos, new Date("2026-11-30T21:00:00Z")).find((x) => x.nombre === nombre);
  if (!a) throw new Error(`falta ${nombre}`);
  return String(a.contenido).slice(1).split("\r\n");
};

describe("archivosExportacion", () => {
  it("vehículos: «Patente» y «N.º de chasis», nunca «VIN»", () => {
    const d = { ...datos, vehiculos: [{ id: "ve1", cliente_id: "c1", marca: "Porsche", modelo: "911", dominio: "AB123CD", vin: "WP0ZZZ99ZTS392124", moneda_valor: "USD" }] };
    const a = archivosExportacion(d, new Date("2026-11-30T21:00:00Z")).find((x) => x.nombre === "vehiculos.csv");
    const [encabezado, fila] = String(a?.contenido).slice(1).split("\r\n");
    expect(encabezado).toContain("Patente;N.º de chasis");
    expect(encabezado).not.toMatch(/VIN|Dominio/);
    expect(fila).toContain("AB123CD;WP0ZZZ99ZTS392124");
  });
  it("trae el LEEME y un CSV por tema, con nombres simples", () => {
    const nombres = archivosExportacion(vacio, new Date()).map((a) => a.nombre);
    expect(nombres[0]).toBe("LEEME.txt");
    expect(nombres).toEqual(expect.arrayContaining(["viajes.csv", "autos.csv", "pagos.csv", "aplicaciones_pago.csv", "constancias.csv", "historial_de_cambios.csv", "usuarios.csv"]));
    expect(nombres.length).toBe(22);
    expect(nombres).toEqual(expect.arrayContaining(["gastos.csv", "mantenimiento_plan.csv", "mantenimientos.csv", "cotizaciones.csv"]));
    for (const n of nombres) expect(n).toMatch(/^[a-z_A-Z.]+$/);
  });

  it("cambia ids por nombres y formatea fechas, horas y montos argentinos", () => {
    expect(csv("viajes.csv")[0].startsWith("Código;Número anterior;Salida")).toBe(true);
    expect(csv("viajes.csv")[1]).toBe("V-0012;187;21/11/2026;;Buenos Aires;Mar del Plata;;Mosquito 1;Carlos;En viaje;;;;;Rodrigo;20/11/2026 00:30");
    const auto = csv("autos.csv")[1].split(";");
    expect(auto.slice(0, 11)).toEqual(["V-0012", "", "", "", "'=Concesionaria Norte", "", "$", "600000", "100000,50", "499999,50", "Parcial"]);
    expect(csv("aplicaciones_pago.csv")[1]).toContain("Porsche 911 (viaje V-0012)");
    expect(csv("pagos.csv")[1]).toContain(";Sí;"); // tiene comprobante, sin la ruta interna
    expect(csv("pagos.csv").join()).not.toContain("x/y.pdf");
    expect(csv("tarifas_consumo.csv")[1]).toBe("(no disponible);Mosquito 1;123,5");
  });

  it("un auto cancelado no suma saldo (no infla la deuda en Excel)", () => {
    const cancelado = { ...datos, items: [{ ...datos.items[0], cancelado: true }], saldos: [{ ...datos.saldos[0], estado_cobro: "cancelado" }] };
    const fila = String(archivosExportacion(cancelado, new Date()).find((a) => a.nombre === "autos.csv")?.contenido).split("\r\n")[1].split(";");
    expect(fila.slice(7, 11)).toEqual(["600000", "100000,50", "", "Cancelado"]);
  });

  it("el cliente con nombre de fórmula y el teléfono con + no se ejecutan en Excel", () => {
    expect(csv("clientes.csv")[1].startsWith("'=Concesionaria Norte;;;'+5491100000000")).toBe(true);
  });

  it("constancias con quién recibió y su DNI, sin firma ni link", () => {
    expect(csv("constancias.csv")[0]).not.toMatch(/firma|token|link/i);
    expect(csv("constancias.csv")[1]).toBe("7;V-0012;Concesionaria Norte;Ana Gómez;27888999;;;22/11/2026 23:10;Chofer (link);;;");
    expect(csv("constancias_autos.csv")[1]).toBe("7;Porsche 911 (viaje V-0012);No;i1");
  });

  it("usuarios sin email y el historial con el cambio en texto", () => {
    expect(csv("usuarios.csv")).toEqual(["Nombre;Rol;Activo;Alta", "Rodrigo;Dueño;Sí;01/11/2026 09:00"]);
    expect(csv("historial_de_cambios.csv")[1]).toBe('20/11/2026 00:30;Viaje;Alta;Rodrigo;;;"{""numero"":12}";');
  });

  it("el LEEME cuenta las filas y avisa de los datos personales", () => {
    const leeme = String(archivosExportacion(datos, new Date("2026-11-30T21:00:00Z"))[0].contenido);
    expect(leeme).toContain("Datos de Rovirosa (demo)");
    expect(leeme).toContain("30/11/2026 18:00");
    expect(leeme).toContain("- constancias.csv: 1");
    expect(leeme).toContain("Ley 25.326");
  });

  it("fechaHora y nombre del zip", () => {
    expect(fechaHora("2026-01-01T02:59:00Z")).toBe("31/12/2025 23:59");
    expect(fechaHora(null)).toBeNull();
    expect(nombreZip("2026-11-30")).toBe("trakroad-datos-2026-11-30.zip");
  });
});

/** Cliente de Supabase de mentira: total de filas y un tope por consulta, como PostgREST. */
function clienteFalso(total: number, tope = 1000, contar = total) {
  const filas = Array.from({ length: total }, (_, i) => ({ id: i }));
  const pedidos: [number, number][] = [];
  const consulta = {
    select: (_c: string, o?: { head?: boolean }) => (o?.head ? Promise.resolve({ count: contar, error: null }) : consulta),
    order: () => consulta,
    range: (a: number, b: number) => {
      pedidos.push([a, b]);
      return Promise.resolve({ data: filas.slice(a, Math.min(b + 1, a + tope)), error: null });
    },
  };
  return { cliente: { from: () => consulta } as never, pedidos };
}

describe("leerCompleto", () => {
  const fuente = { tabla: "auditoria", columnas: "*", orden: ["id"] };
  it("lee de a páginas hasta el final", async () => {
    const { cliente, pedidos } = clienteFalso(2500);
    expect((await leerCompleto(cliente, fuente)).length).toBe(2500);
    expect(pedidos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("con un múltiplo exacto pide una página vacía y termina", async () => {
    const { cliente } = clienteFalso(2000);
    expect((await leerCompleto(cliente, fuente)).length).toBe(2000);
  });
  it("si la base corta antes (tope más chico que la página), falla en vez de entregar menos", async () => {
    const { cliente } = clienteFalso(2500, 500);
    await expect(leerCompleto(cliente, fuente)).rejects.toThrow("Exportación incompleta en auditoria: 500 de 2500");
  });
});

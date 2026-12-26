import { describe, expect, it } from "vitest";
import { type AvisoCorto, type ChoferCorto, type ClienteCorto, type UnidadCorta, resumirChoferes, resumirClientes, resumirUnidades } from "./resumenes";

const enlace = { texto: "Ver", href: "/x" };

const choferes: ChoferCorto[] = [
  { id: "1", nombre: "Juan Gómez", activo: true, proximos: [{ numero: 12, fecha_salida: "2026-12-28" }, { numero: 15, fecha_salida: "2027-01-04" }] },
  { id: "2", nombre: "Pedro Díaz", activo: true, proximos: [] },
  { id: "3", nombre: "Ramón Ruiz", activo: false, proximos: [] },
];

describe("resumirChoferes", () => {
  it("de los dados de baja va solo la cantidad, salvo que se pregunte por uno", () => {
    expect(JSON.stringify(resumirChoferes(choferes, null, enlace).datos)).not.toContain("Ramón");
    expect(JSON.stringify(resumirChoferes(choferes, "ramon", enlace).datos)).toContain("Ramón Ruiz");
  });

  it("cuenta activos y dados de baja por separado", () => {
    const r = resumirChoferes(choferes, null, enlace);
    expect(r.datos).toMatchObject({ cantidad_choferes_activos: 2, cantidad_choferes_dados_de_baja: 1 });
    expect(r.resumen[0]).toBe("Tenés 2 choferes activos y 1 dado de baja.");
    expect(r.resumen).toContain("Juan Gómez: 2 viajes por salir");
  });

  it("un chofer por nombre (sin tildes ni mayúsculas) trae sus próximos viajes con código y fecha", () => {
    const r = resumirChoferes(choferes, "gomez", enlace);
    expect(r.resumen).toEqual(["Juan Gómez: 2 viajes por salir.", "V-0012 · sale el 28/12/2026", "V-0015 · sale el 04/01/2027"]);
    expect(r.datos.choferes).toEqual([
      {
        chofer: "Juan Gómez",
        activo: true,
        cantidad_viajes_por_salir: 2,
        proximos_viajes: [
          { codigo: "V-0012", salida: "28/12/2026" },
          { codigo: "V-0015", salida: "04/01/2027" },
        ],
      },
    ]);
  });

  it("si el nombre coincide con varios, los nombra (también a los dados de baja) para preguntar cuál", () => {
    const juanes: ChoferCorto[] = [
      { id: "1", nombre: "Juan Gómez", activo: true, proximos: [] },
      { id: "2", nombre: "Juan Pérez", activo: false, proximos: [] },
      { id: "3", nombre: "Pedro", activo: true, proximos: [] },
    ];
    const r = resumirChoferes(juanes, "juan", enlace);
    expect(r.resumen[0]).toBe("Encontré 2 choferes con «juan»: Juan Gómez, Juan Pérez (dado de baja).");
    expect(r.datos).toMatchObject({ aclaracion: "Las cantidades son solo de los que coinciden con el filtro.", cantidad_choferes_total: 2 });
  });

  it("si están todos dados de baja no dice «Tenés 0»", () => {
    expect(resumirChoferes([{ id: "9", nombre: "Ex", activo: false, proximos: [] }, { id: "8", nombre: "Ex2", activo: false, proximos: [] }], null, enlace).resumen[0]).toBe(
      "No tenés choferes activos (2 dados de baja).",
    );
  });

  it("sin coincidencias o sin choferes lo dice", () => {
    expect(resumirChoferes(choferes, "Zoe", enlace).resumen).toEqual(["No encontré un chofer que se llame «Zoe»."]);
    expect(resumirChoferes([], null, enlace).resumen).toEqual(["No tenés choferes cargados."]);
  });
});

const unidades: UnidadCorta[] = [
  { id: "u1", nombre: "Mosquito 1", patente: "AB123CD", tipo: "mosquito", capacidad_autos: 9, chofer: "Juan Gómez", activa: true, proximos: [] },
  { id: "u2", nombre: "Amarok", patente: null, tipo: "camioneta_carro", capacidad_autos: 1, chofer: null, activa: true, proximos: [{ numero: 3, fecha_salida: "2026-12-30" }] },
];
const avisos: AvisoCorto[] = [
  { unidad_id: "u1", control: "Service", estado: { estado: "vencido", proximaFecha: null, faltanKm: -1500 } },
  { unidad_id: "u1", control: "VTV", estado: { estado: "proximo", proximaFecha: "2027-01-10", faltanKm: null } },
  { unidad_id: "u2", control: "Seguro", estado: { estado: "ok", proximaFecha: "2027-06-01", faltanKm: null } },
];

describe("resumirUnidades", () => {
  it("lista tipo, capacidad y lo vencido, sin los controles al día", () => {
    const r = resumirUnidades(unidades, avisos, null, enlace);
    expect(r.resumen).toEqual(["Tenés 2 unidades activas.", "Mosquito 1: camión mosquito, 9 autos", "Amarok: camioneta con carro, 1 auto", "Mosquito 1: Service vencido"]);
    const [m, a] = r.datos.unidades as Record<string, unknown>[];
    expect(m).not.toHaveProperty("patente");
    expect(m.mantenimiento_vencido_o_por_vencer).toEqual([
      { control: "Service", estado: "vencido", pasado_por: "1.500 km" },
      { control: "VTV", estado: "por vencer", fecha: "10/01/2027" },
    ]);
    expect(a.mantenimiento_vencido_o_por_vencer).toEqual([]);
  });

  it("sin mantenimiento prendido no inventa que está todo al día", () => {
    const r = resumirUnidades(unidades, null, null, enlace);
    expect(r.datos.aviso).toBe("La empresa no lleva el mantenimiento en TrakRoad.");
    expect((r.datos.unidades as Record<string, unknown>[])[0]).not.toHaveProperty("mantenimiento_vencido_o_por_vencer");
  });

  it("trae el total de autos ya sumado (la IA no suma) y los km de un control vencido", () => {
    expect(resumirUnidades(unidades, avisos, null, enlace).datos).toMatchObject({ cantidad_unidades_total: 2, cantidad_autos_entre_las_activas: 10 });
    expect(resumirUnidades(unidades, avisos, "mosquito", enlace).resumen).toContain("Service: vencido (pasado por 1.500 km)");
  });

  it("una unidad por nombre", () => {
    expect(resumirUnidades(unidades, avisos, "amarok", enlace).resumen).toEqual([
      "Amarok: camioneta con carro, lleva 1 auto.",
      "V-0003 · sale el 30/12/2026",
    ]);
  });
});

const cliente = (o: Partial<ClienteCorto>): ClienteCorto => ({
  id: "c",
  nombre: "X",
  tipo: "particular",
  ciudad: null,
  activo: true,
  saldo: {},
  vencido: {},
  aFavor: {},
  viajes: 0,
  ultimoViaje: null,
  ...o,
});

describe("resumirClientes", () => {
  const clientes = [
    cliente({ id: "a", nombre: "Autos del Sur", tipo: "concesionaria", viajes: 4, ultimoViaje: "2026-12-10", saldo: { ARS: 150000000 } }),
    cliente({ id: "b", nombre: "Bea Pérez", viajes: 9, aFavor: { USD: 50000 } }),
    cliente({ id: "c", nombre: "Viejo Cliente", activo: false, viajes: 20 }),
  ];

  it("cuenta por tipo y ordena por los que más viajan, primero los activos", () => {
    const r = resumirClientes(clientes, null);
    expect(r.datos).toMatchObject({ cantidad_clientes_activos: 2, cantidad_clientes_dados_de_baja: 1, clientes_activos_por_tipo: { concesionaria: 1, particular: 1 } });
    expect((r.datos.clientes as { cliente: string }[]).map((c) => c.cliente)).toEqual(["Bea Pérez", "Autos del Sur", "Viejo Cliente"]);
    expect(r.enlace.href).toBe("/clientes");
    expect((r.datos.clientes as object[])[0]).not.toHaveProperty("ciudad");
  });

  it("un cliente: viajes, último viaje, deuda y saldo a favor ya escritos", () => {
    const r = resumirClientes(clientes, "sur");
    expect(r.resumen).toEqual(["Autos del Sur: 4 viajes, última salida el 10/12/2026. Te debe $ 1.500.000."]);
    expect(r.enlace).toEqual({ texto: "Ver a Autos del Sur", href: "/clientes/a" });
    expect(resumirClientes(clientes, "perez").resumen).toEqual(["Bea Pérez: 9 viajes. No te debe nada.", "Tiene US$ 500 a favor sin aplicar."]);
  });

  it("dice lo vencido y si el cliente está dado de baja", () => {
    const c = cliente({ id: "v", nombre: "Viejo SA", activo: false, viajes: 3, saldo: { ARS: 100000 }, vencido: { ARS: 100000 } });
    expect(resumirClientes([c], "viejo").resumen[0]).toBe("Viejo SA (dado de baja): 3 viajes. Te debe $ 1.000 (vencido: $ 1.000).");
  });

  it("sin coincidencias lo dice", () => {
    expect(resumirClientes(clientes, "Zeta").resumen).toEqual(["No encontré un cliente que se llame «Zeta»."]);
  });
});

import { describe, expect, it } from "vitest";
import {
  type AutoBorrador,
  numeroDeCodigo,
  armarViaje,
  avisosFechaPedida,
  avisosDisponibilidad,
  textoPedido,
  clientesParecidos,
  estadoAnterior,
  parsearPrecio,
  puedeCancelar,
  siguienteEstado,
  textoAvanzar,
  validarCapacidad,
  type ViajeBorrador,
} from "./viajes";

const auto = (parcial: Partial<AutoBorrador> = {}): AutoBorrador => ({
  cliente_id: "c1",
  cliente_nuevo: null,
  vehiculo_id: null,
  marca: "Ford",
  modelo: "Mustang",
  precio: "950.000",
  // Entrega 1b: sin patente ni chasis hace falta «Lo completo después» (las pruebas de eso, abajo).
  identificar_despues: true,
  ...parcial,
});

const borrador = (parcial: Partial<ViajeBorrador> = {}): ViajeBorrador => ({
  origen: "Buenos Aires",
  destino: "Córdoba",
  tarifa_id: "t1",
  moneda: "ARS",
  fecha_salida: "2026-11-27",
  fecha_llegada: null,
  unidad_id: "u1",
  unidad_nombre: "Mosquito 1",
  capacidad: 3,
  chofer_id: "ch1",
  notas: "",
  autos: [auto(), auto({ cliente_id: "c2", marca: "Porsche", modelo: "911" })],
  ...parcial,
});

describe("estados del viaje", () => {
  it("avanza paso a paso y no se pasa del final", () => {
    expect(siguienteEstado("programado")).toBe("en_retiro");
    expect(siguienteEstado("reprogramado")).toBe("en_retiro");
    expect(siguienteEstado("en_retiro")).toBe("en_viaje");
    expect(siguienteEstado("en_viaje")).toBe("entregado");
    expect(siguienteEstado("entregado")).toBe("cerrado");
    expect(siguienteEstado("cerrado")).toBeNull();
    expect(siguienteEstado("cancelado")).toBeNull();
  });

  it("deshace un paso", () => {
    expect(estadoAnterior("en_retiro")).toBe("programado");
    expect(estadoAnterior("en_viaje")).toBe("programado");
    expect(estadoAnterior("entregado")).toBe("en_viaje");
    expect(estadoAnterior("cerrado")).toBe("entregado");
    expect(estadoAnterior("programado")).toBeNull();
    expect(estadoAnterior("cancelado")).toBeNull();
  });

  it("nombra el botón del siguiente paso", () => {
    expect(textoAvanzar("programado")).toBe("Marcar en retiro");
    expect(textoAvanzar("en_viaje")).toBe("Marcar entregado");
    expect(textoAvanzar("entregado")).toBe("Cerrar viaje");
    expect(textoAvanzar("cerrado")).toBeNull();
  });

  it("solo cancela viajes sin pagos que todavía no salieron", () => {
    expect(puedeCancelar("programado")).toBe(true);
    expect(puedeCancelar("en_retiro")).toBe(true);
    expect(puedeCancelar("en_viaje")).toBe(false);
    expect(puedeCancelar("cancelado")).toBe(false);
  });
});

describe("validarCapacidad", () => {
  it("acepta hasta la capacidad y explica cuando se pasa", () => {
    expect(validarCapacidad(3, 3, "Mosquito 1")).toBeNull();
    expect(validarCapacidad(4, 3, "Mosquito 1")).toBe("Mosquito 1 lleva hasta 3 autos.");
    expect(validarCapacidad(2, 1, "Camioneta")).toBe("Camioneta lleva hasta 1 auto.");
  });
});

describe("parsearPrecio", () => {
  it("acepta cero (un favor, un viaje propio) y montos normales", () => {
    expect(parsearPrecio("0")).toEqual({ ok: true, centavos: 0 });
    expect(parsearPrecio("$ 0,00")).toEqual({ ok: true, centavos: 0 });
    expect(parsearPrecio("950.000")).toEqual({ ok: true, centavos: 95_000_000 });
  });

  it("sigue rechazando lo inválido", () => {
    expect(parsearPrecio("").ok).toBe(false);
    expect(parsearPrecio("-10").ok).toBe(false);
  });
});

describe("armarViaje", () => {
  it("arma un viaje con dos autos y su total", () => {
    const r = armarViaje(borrador());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.total).toBe(190_000_000);
    expect(r.autosEnCero).toBe(0);
    expect(r.items).toEqual([
      { cliente_id: "c1", vehiculo: { marca: "Ford", modelo: "Mustang" }, identificar_despues: true, precio_centavos: 95_000_000 },
      { cliente_id: "c2", vehiculo: { marca: "Porsche", modelo: "911" }, identificar_despues: true, precio_centavos: 95_000_000 },
    ]);
  });

  it("usa un vehículo existente sin pedir marca y modelo", () => {
    const r = armarViaje(borrador({ autos: [auto({ vehiculo_id: "v1", marca: "", modelo: "", identificar_despues: false, ya_identificado: true })] }));
    expect(r.ok && r.items[0]).toEqual({ cliente_id: "c1", vehiculo_id: "v1", precio_centavos: 95_000_000 });
  });

  it("crea un cliente nuevo con nombre y WhatsApp opcional", () => {
    const r = armarViaje(
      borrador({ autos: [auto({ cliente_id: null, cliente_nuevo: { nombre: "  Ana Gómez ", whatsapp: "" } })] }),
    );
    expect(r.ok && r.items[0]).toMatchObject({ cliente_nuevo: { nombre: "Ana Gómez", whatsapp: null } });
  });

  it("cliente nuevo: el WhatsApp se guarda en formato internacional", () => {
    const r = armarViaje(borrador({ autos: [auto({ cliente_id: null, cliente_nuevo: { nombre: "Ana", whatsapp: "011 15 6455-2139" } })] }));
    expect(r.ok && r.items[0]).toMatchObject({ cliente_nuevo: { nombre: "Ana", whatsapp: "5491164552139" } });
  });

  it("acepta precio cero pero lo cuenta para pedir confirmación", () => {
    const r = armarViaje(borrador({ autos: [auto({ precio: "0" })] }));
    expect(r.ok && r.autosEnCero).toBe(1);
  });

  it.each<[string, Partial<ViajeBorrador>, string]>([
    ["sin ruta", { origen: " ", destino: "Córdoba" }, "Elegí la ruta o escribí origen y destino."],
    ["ruta circular", { destino: "buenos aires" }, "El origen y el destino son iguales."],
    ["sin unidad", { unidad_id: null }, "Elegí la unidad."],
    ["fecha inválida", { fecha_salida: "27/11/2026" }, "Revisá la fecha de salida."],
    ["llega antes de salir", { fecha_llegada: "2026-11-26" }, "La llegada no puede ser antes de la salida."],
    ["sin autos", { autos: [] }, "Agregá al menos un auto."],
    ["más autos que la capacidad", { capacidad: 1, unidad_nombre: "Camioneta" }, "Camioneta lleva hasta 1 auto."],
    ["auto sin cliente", { autos: [auto(), auto({ cliente_id: null })] }, "Elegí el cliente del auto 2."],
    [
      "cliente nuevo sin nombre",
      { autos: [auto({ cliente_id: null, cliente_nuevo: { nombre: " ", whatsapp: "" } })] },
      "Escribí el nombre del cliente nuevo (auto 1).",
    ],
    [
      "WhatsApp inválido",
      { autos: [auto({ cliente_id: null, cliente_nuevo: { nombre: "Ana", whatsapp: "123" } })] },
      "Auto 1: Revisá el WhatsApp: escribilo con característica, por ejemplo 11 5555-1234.",
    ],
    [
      "WhatsApp con 15 y sin característica",
      { autos: [auto({ cliente_id: null, cliente_nuevo: { nombre: "Ana", whatsapp: "15 6455-2139" } })] },
      "Auto 1: Falta la característica: escribí el número completo, por ejemplo 11 6455-2139 (sin el 15).",
    ],
    ["auto sin modelo", { autos: [auto({ modelo: "" })] }, "Escribí marca y modelo del auto 1."],
    ["precio inválido", { autos: [auto({ precio: "abc" })] }, "Auto 1: No entiendo ese monto. Escribilo así: 1.250.000"],
  ])("rechaza %s", (_caso, cambios, error) => {
    expect(armarViaje(borrador(cambios))).toEqual({ ok: false, error });
  });
});

describe("Patente y N.º de chasis", () => {
  it("auto nuevo: los manda normalizados dentro de vehiculo", () => {
    const r = armarViaje(borrador({ autos: [auto({ dominio: "ab-123 cd", chasis: " 8ap zz9 87654321 " })] }));
    expect(r.ok && r.items[0]).toEqual({
      cliente_id: "c1",
      vehiculo: { marca: "Ford", modelo: "Mustang", dominio: "AB123CD", chasis: "8APZZ987654321" },
      precio_centavos: 95_000_000,
    });
  });
  it("vacíos con «Lo completo después»: no se manda patente ni chasis, solo el flag", () => {
    const r = armarViaje(borrador({ autos: [auto({ dominio: "", chasis: "  " })] }));
    expect(r.ok && r.items[0]).toEqual({ cliente_id: "c1", vehiculo: { marca: "Ford", modelo: "Mustang" }, identificar_despues: true, precio_centavos: 95_000_000 });
  });
  it("auto existente: manda lo que se escribió para completarlo (la base no pisa lo que ya tiene)", () => {
    const r = armarViaje(borrador({ autos: [auto({ vehiculo_id: "v1", dominio: "ab 123 cd" })] }));
    expect(r.ok && r.items[0]).toEqual({ cliente_id: "c1", vehiculo_id: "v1", vehiculo: { dominio: "AB123CD" }, precio_centavos: 95_000_000 });
  });
  it("auto existente que ya tiene patente o chasis, sin nada escrito: solo el vehiculo_id", () => {
    const r = armarViaje(borrador({ autos: [auto({ vehiculo_id: "v1", dominio: "", chasis: "", identificar_despues: false, ya_identificado: true })] }));
    expect(r.ok && r.items[0]).toEqual({ cliente_id: "c1", vehiculo_id: "v1", precio_centavos: 95_000_000 });
  });
  it("auto existente: también valida lo que se escribió", () => {
    expect(armarViaje(borrador({ autos: [auto({ vehiculo_id: "v1", dominio: "AB1" })] }))).toEqual({
      ok: false,
      error: "Auto 1: Revisá la patente: tiene que tener entre 5 y 10 letras y números.",
    });
  });
  it("tildes: «ÁB 123 CD» se manda como AB123CD", () => {
    const r = armarViaje(borrador({ autos: [auto({ dominio: "ÁB 123 CD" })] }));
    expect(r.ok && r.items[0]).toMatchObject({ vehiculo: { dominio: "AB123CD" } });
  });
  it("chasis de 1 carácter vale (hay autos viejos con chasis cortos)", () => {
    const r = armarViaje(borrador({ autos: [auto({ chasis: "7" })] }));
    expect(r.ok && r.items[0]).toMatchObject({ vehiculo: { chasis: "7" } });
  });
  it.each<[string, Partial<AutoBorrador>, string]>([
    ["patente corta", { dominio: "AB-1" }, "Auto 1: Revisá la patente: tiene que tener entre 5 y 10 letras y números."],
    ["patente larga", { dominio: "ABCDEFGHIJK" }, "Auto 1: Revisá la patente: tiene que tener entre 5 y 10 letras y números."],
    ["chasis largo", { chasis: "9".repeat(26) }, "Auto 1: Revisá el N.º de chasis: tiene que tener hasta 25 letras y números."],
  ])("rechaza %s", (_caso, cambios, error) => {
    expect(armarViaje(borrador({ autos: [auto(cambios)] }))).toEqual({ ok: false, error });
  });
  it("una patente que no parece argentina no frena (solo es un aviso en la pantalla)", () => {
    expect(armarViaje(borrador({ autos: [auto({ dominio: "XYZ9999" })] })).ok).toBe(true);
  });
});

describe("avisosDisponibilidad", () => {
  const viajes = [
    { numero: 5, unidad_id: "u1", chofer_id: "ch1", fecha_salida: "2026-11-26", fecha_llegada_estimada: "2026-11-28", estado: "programado" as const },
    { numero: 6, unidad_id: "u2", chofer_id: "ch2", fecha_salida: "2026-11-27", fecha_llegada_estimada: null, estado: "cancelado" as const },
  ];
  const bloqueos = [
    { unidad_id: "u2", chofer_id: null, desde: "2026-11-27", hasta: "2026-11-27", motivo: "service" as const },
    { unidad_id: null, chofer_id: "ch3", desde: "2026-11-20", hasta: "2026-11-30", motivo: "vacaciones" as const },
  ];
  const consulta = { unidad_id: "u1", unidad_nombre: "Mosquito 1", chofer_id: "ch1", chofer_nombre: "Chofer A", desde: "2026-11-27", hasta: "2026-11-27" };

  it("avisa si la unidad o el chofer ya tienen un viaje que se superpone", () => {
    expect(avisosDisponibilidad(consulta, viajes, bloqueos)).toEqual([
      "Mosquito 1 ya tiene el viaje V-0005 (26/11/2026).",
      "Chofer A ya maneja el viaje V-0005 (26/11/2026).",
    ]);
  });

  it("ignora viajes cancelados y avisa bloqueos de unidad o chofer", () => {
    expect(
      avisosDisponibilidad(
        { ...consulta, unidad_id: "u2", unidad_nombre: "Mosquito 2", chofer_id: "ch3", chofer_nombre: "Chofer B" },
        viajes,
        bloqueos,
      ),
    ).toEqual(["Mosquito 2 está en service del 27/11/2026 al 27/11/2026.", "Chofer B está de vacaciones del 20/11/2026 al 30/11/2026."]);
  });

  it("sin conflictos no avisa nada", () => {
    expect(avisosDisponibilidad({ ...consulta, desde: "2026-12-10", hasta: "2026-12-10" }, viajes, bloqueos)).toEqual([]);
  });
});

describe("clientesParecidos", () => {
  const clientes = [
    { id: "1", nombre: "Juan Pérez (ficticio)" },
    { id: "2", nombre: "Autos del Sur SA (ficticia)" },
  ];
  it("sugiere clientes existentes con nombre parecido, sin importar tildes ni mayúsculas", () => {
    expect(clientesParecidos("juan perez", clientes).map((c) => c.id)).toEqual(["1"]);
    expect(clientesParecidos("Ju", clientes)).toEqual([]);
    expect(clientesParecidos("Ana", clientes)).toEqual([]);
  });
});

describe("Se entrega en (viajes con varias paradas)", () => {
  it("cada auto guarda dónde se entrega, limpio; vacío no se manda", () => {
    const r = armarViaje(borrador({ autos: [auto({ entrega: "  Bariloche,   Río Negro " }), auto({ entrega: "" }), auto()] }));
    expect(r.ok && r.items.map((i) => i.entrega)).toEqual(["Bariloche, Río Negro", undefined, undefined]);
  });
  it("más de 120 letras no", () => {
    const r = armarViaje(borrador({ autos: [auto({ entrega: "x".repeat(121) })] }));
    expect(r).toEqual({ ok: false, error: "Auto 1: el lugar de entrega es muy largo (hasta 120 letras)." });
  });
});

describe("Fecha que pidió el cliente", () => {
  it("cada auto manda su fecha y su margen; sin fecha no se manda nada", () => {
    const r = armarViaje(
      borrador({ autos: [auto({ fecha_deseada: "2026-12-05", flexibilidad: 2 }), auto({ fecha_deseada: "", flexibilidad: 7 }), auto()] }),
    );
    expect(r.ok && r.items.map((i) => [i.fecha_deseada, i.flexibilidad_dias])).toEqual([
      ["2026-12-05", 2],
      [undefined, undefined],
      [undefined, undefined],
    ]);
  });
  it("fecha que no existe o mal escrita: error con el número de auto", () => {
    expect(armarViaje(borrador({ autos: [auto({ fecha_deseada: "2026-02-30" })] }))).toEqual({
      ok: false,
      error: "Auto 1: revisá la fecha que pidió el cliente.",
    });
    expect(armarViaje(borrador({ autos: [auto(), auto({ fecha_deseada: "05/12/2026" })] }))).toEqual({
      ok: false,
      error: "Auto 2: revisá la fecha que pidió el cliente.",
    });
  });
  it("el margen va de 0 a 30 días enteros", () => {
    for (const flexibilidad of [-1, 31, 2.5]) {
      expect(armarViaje(borrador({ autos: [auto({ fecha_deseada: "2026-12-05", flexibilidad })] }))).toEqual({
        ok: false,
        error: "Auto 1: el margen va de 0 a 30 días.",
      });
    }
  });
  it("texto: día exacto, ±1 día, ±N días", () => {
    expect(textoPedido("2026-12-05", 0)).toBe("05/12/2026 (día exacto)");
    expect(textoPedido("2026-12-05", 1)).toBe("05/12/2026 (±1 día)");
    expect(textoPedido("2026-12-05", 7)).toBe("05/12/2026 (±7 días)");
  });
  it("avisa a cada cliente fuera de lo que pidió; dentro del margen no", () => {
    const autos = [
      { cliente: "Concesionaria Norte", fecha_deseada: "2026-12-05", flexibilidad: 2 },
      { cliente: "Juan Pérez", fecha_deseada: "2026-12-09", flexibilidad: 0 },
      { cliente: "Sin fecha", fecha_deseada: null, flexibilidad: 0 },
    ];
    expect(avisosFechaPedida("2026-12-07", autos)).toEqual([
      "Juan Pérez lo pidió para el 09/12/2026 (día exacto) y el viaje sale antes, el 07/12/2026.",
    ]);
    expect(avisosFechaPedida("2026-12-08", autos)).toEqual([
      "Concesionaria Norte lo pidió para el 05/12/2026 (±2 días) y el viaje sale después, el 08/12/2026.",
      "Juan Pérez lo pidió para el 09/12/2026 (día exacto) y el viaje sale antes, el 08/12/2026.",
    ]);
    expect(avisosFechaPedida("2026-12-03", [autos[0]])).toEqual([]);
    expect(avisosFechaPedida("", autos)).toEqual([]);
  });
  it("dos autos del mismo cliente con la misma fecha: un solo aviso", () => {
    const dos = [
      { cliente: "Juan Pérez", fecha_deseada: "2026-12-09", flexibilidad: 0 },
      { cliente: "Juan Pérez", fecha_deseada: "2026-12-09", flexibilidad: 0 },
    ];
    expect(avisosFechaPedida("2026-12-01", dos)).toHaveLength(1);
  });
  it("fechas fuera de 2020 a 2100 no se aceptan", () => {
    for (const fecha_deseada of ["1999-12-31", "2101-01-01", "0001-01-01"]) {
      expect(armarViaje(borrador({ autos: [auto({ fecha_deseada })] }))).toEqual({ ok: false, error: "Auto 1: revisá la fecha que pidió el cliente." });
    }
  });
});

describe("Patente o chasis obligatorios (entrega 1b)", () => {
  const sinNada = { dominio: "", chasis: "", identificar_despues: false };
  it("auto nuevo sin patente, sin chasis y sin «Lo completo después»: error con el número de auto", () => {
    expect(armarViaje(borrador({ autos: [auto(), auto({ ...sinNada, marca: "Audi", modelo: "R8" })] }))).toEqual({
      ok: false,
      error: "Auto 2: cargá la patente o el N.º de chasis, o marcá «Lo completo después».",
    });
  });
  it("se valida después de marca y modelo y antes del precio", () => {
    expect(armarViaje(borrador({ autos: [auto({ ...sinNada, marca: "" })] }))).toEqual({ ok: false, error: "Escribí marca y modelo del auto 1." });
    expect(armarViaje(borrador({ autos: [auto({ ...sinNada, precio: "abc" })] }))).toEqual({
      ok: false,
      error: "Auto 1: cargá la patente o el N.º de chasis, o marcá «Lo completo después».",
    });
  });
  it("con la patente sola o el chasis solo alcanza, y no manda el flag", () => {
    const conPatente = armarViaje(borrador({ autos: [auto({ ...sinNada, dominio: "AB 123 CD" })] }));
    const conChasis = armarViaje(borrador({ autos: [auto({ ...sinNada, chasis: "8AJBA3CD5K1234567" })] }));
    expect(conPatente.ok && conPatente.items[0].identificar_despues).toBeUndefined();
    expect(conChasis.ok && conChasis.items[0]).toMatchObject({ vehiculo: { chasis: "8AJBA3CD5K1234567" } });
  });
  it("si se escribió algo, el flag no se manda aunque haya quedado marcado", () => {
    const r = armarViaje(borrador({ autos: [auto({ dominio: "AB123CD", identificar_despues: true })] }));
    expect(r.ok && r.items[0].identificar_despues).toBeUndefined();
  });
  it("auto existente sin patente ni chasis: igual que uno nuevo", () => {
    expect(armarViaje(borrador({ autos: [auto({ ...sinNada, vehiculo_id: "v1" })] }))).toEqual({
      ok: false,
      error: "Auto 1: cargá la patente o el N.º de chasis, o marcá «Lo completo después».",
    });
    const despues = armarViaje(borrador({ autos: [auto({ ...sinNada, vehiculo_id: "v1", identificar_despues: true })] }));
    expect(despues.ok && despues.items[0]).toEqual({ cliente_id: "c1", vehiculo_id: "v1", identificar_despues: true, precio_centavos: 95_000_000 });
  });
  it("cuenta los autos que quedan sin patente ni chasis (para el resumen de la barra)", () => {
    const r = armarViaje(borrador({ autos: [auto(), auto({ dominio: "AB123CD", identificar_despues: false })] }));
    expect(r.ok && r.sinIdentificar).toBe(1);
  });
  it("auto existente que ya tiene patente o chasis: no pide nada", () => {
    const r = armarViaje(borrador({ autos: [auto({ ...sinNada, vehiculo_id: "v1", ya_identificado: true })] }));
    expect(r.ok).toBe(true);
  });
});

describe("numeroDeCodigo", () => {
  it("lee el código nuevo: busca solo por el número actual", () => {
    for (const t of ["V-12", "v12", "V-0012", "v 12", " V - 0012 ", "Viaje V-0012"]) {
      expect(numeroDeCodigo(t)).toEqual({ numero: 12, soloActual: true });
    }
  });
  it("con # o solo el número también busca por el número de antes", () => {
    for (const t of ["#12", "# 12", "12", "0012", "Viaje #12", "viaje 12"]) {
      expect(numeroDeCodigo(t)).toEqual({ numero: 12, soloActual: false });
    }
    expect(numeroDeCodigo("#187")).toEqual({ numero: 187, soloActual: false });
  });
  it("lo que no es un código da null", () => {
    for (const t of ["V-", "abc", "1.2", "1234567890", "", "   ", "V-0", "#0", "AB 123 CD", "12a"]) {
      expect(numeroDeCodigo(t)).toBeNull();
    }
  });
  it("hasta 9 cifras", () => {
    expect(numeroDeCodigo("123456789")).toEqual({ numero: 123456789, soloActual: false });
  });
});

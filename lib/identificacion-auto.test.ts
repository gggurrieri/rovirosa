import { describe, expect, it } from "vitest";
import {
  BUSQUEDA_MIN,
  BUSQUEDA_PARCIAL_MIN,
  MENSAJE_BUSQUEDA_CORTA,
  MENSAJE_CHASIS,
  MENSAJE_PATENTE,
  avisoPatente,
  bloqueoSinIdentificar,
  mensajeYaEstaba,
  limpiarIdentificaciones,
  buscarAutoCargado,
  cambiosIdentificacion,
  versionIdentificacion,
  enmascararChasis,
  mensajeAutoCargado,
  nombreAuto,
  esBusquedaValida,
  formatearPatente,
  mensajeRepetido,
  normalizarIdentificacion,
  textoIdentificacion,
  textoIdentificacionConstancia,
  validarIdentificacion,
  AVISO_CHASIS,
  AYUDA_PATENTE,
  REPETIDO_CHOFER,
  agruparChasis,
  avisoAlEntregar,
  avisoQuedaronSinIdentificar,
  avisoChasis,
  esChasisEnmascarado,
  estaIdentificado,
  mensajeFaltaIdentificacion,
  mensajeYaCargado,
  pendienteDeIdentificar,
  textoSinIdentificar,
} from "./identificacion-auto";

describe("normalizarIdentificacion", () => {
  it("pasa a mayúsculas y deja solo letras y números (igual que la base)", () => {
    expect(normalizarIdentificacion("ab-123 cd")).toBe("AB123CD");
    expect(normalizarIdentificacion(" abc.123 ")).toBe("ABC123");
    expect(normalizarIdentificacion("1hgcm82633a004352")).toBe("1HGCM82633A004352");
  });
  it("vacío o sin letras ni números → null", () => {
    expect(normalizarIdentificacion("")).toBeNull();
    expect(normalizarIdentificacion("   ")).toBeNull();
    expect(normalizarIdentificacion(" - . ")).toBeNull();
    expect(normalizarIdentificacion(null)).toBeNull();
    expect(normalizarIdentificacion(undefined)).toBeNull();
  });
  it("saca la tilde antes de limpiar, igual que la base (translate)", () => {
    expect(normalizarIdentificacion("ÁB 123 CD")).toBe("AB123CD");
    expect(normalizarIdentificacion("áb-123-çd")).toBe("AB123CD");
    expect(normalizarIdentificacion("ñab123")).toBe("NAB123");
    expect(normalizarIdentificacion("ÁB-123 cd ñ")).toBe("AB123CDN");
  });
  it("lo que la base no traduce, lo saca (igual que la base)", () => {
    expect(normalizarIdentificacion("straße12")).toBe("STRAE12");
    expect(normalizarIdentificacion("Åb123")).toBe("B123");
  });
});

describe("formatearPatente", () => {
  it("formato nuevo: AB 123 CD", () => {
    expect(formatearPatente("AB123CD")).toBe("AB 123 CD");
    expect(formatearPatente("ab-123-cd")).toBe("AB 123 CD");
  });
  it("formato viejo: ABC 123", () => {
    expect(formatearPatente("ABC123")).toBe("ABC 123");
  });
  it("motos: A 123 BCD (nueva) y 123 ABC (vieja)", () => {
    expect(formatearPatente("A123BCD")).toBe("A 123 BCD");
    expect(formatearPatente("a-123-bcd")).toBe("A 123 BCD");
    expect(formatearPatente("123ABC")).toBe("123 ABC");
  });
  it("otras quedan como están", () => {
    expect(formatearPatente("XYZ9999")).toBe("XYZ9999");
  });
});

describe("avisoPatente", () => {
  it("sin aviso para patentes argentinas o vacías", () => {
    expect(avisoPatente("AB 123 CD")).toBeNull();
    expect(avisoPatente("abc-123")).toBeNull();
    expect(avisoPatente("A 123 BCD")).toBeNull();
    expect(avisoPatente("123ABC")).toBeNull();
    expect(avisoPatente("")).toBeNull();
  });
  it("aviso suave (no error) si no parece argentina", () => {
    expect(avisoPatente("XYZ9999")).toBe("No parece una patente argentina. Si es de otro país, dejala así.");
    expect(avisoPatente("BRA2E19")).not.toBeNull();
  });
});

describe("validarIdentificacion", () => {
  it("acepta vacío (los dos son opcionales)", () => {
    expect(validarIdentificacion({ dominio: "", chasis: "" })).toEqual({ ok: true, dominio: null, chasis: null });
    expect(validarIdentificacion({})).toEqual({ ok: true, dominio: null, chasis: null });
  });
  it("normaliza lo que viene bien", () => {
    expect(validarIdentificacion({ dominio: "ab 123 cd", chasis: "8ap-xyz 123456" })).toEqual({ ok: true, dominio: "AB123CD", chasis: "8APXYZ123456" });
  });
  it("patente: entre 5 y 10 letras y números, igual que la base", () => {
    expect(validarIdentificacion({ dominio: "AB12" })).toEqual({ ok: false, error: MENSAJE_PATENTE });
    expect(validarIdentificacion({ dominio: "AB123" })).toMatchObject({ ok: true, dominio: "AB123" });
    expect(validarIdentificacion({ dominio: "A".repeat(10) })).toMatchObject({ ok: true });
    expect(validarIdentificacion({ dominio: "A".repeat(11) })).toEqual({ ok: false, error: MENSAJE_PATENTE });
  });
  it("chasis: de 1 a 25 letras y números, igual que la base", () => {
    expect(validarIdentificacion({ chasis: "1" })).toMatchObject({ ok: true, chasis: "1" });
    expect(validarIdentificacion({ chasis: "123" })).toMatchObject({ ok: true, chasis: "123" });
    expect(validarIdentificacion({ chasis: "9".repeat(25) })).toMatchObject({ ok: true });
    expect(validarIdentificacion({ chasis: "9".repeat(26) })).toEqual({ ok: false, error: MENSAJE_CHASIS });
  });
  it("los mensajes dicen «N.º de chasis», nunca VIN", () => {
    expect(MENSAJE_PATENTE).toBe("Revisá la patente: tiene que tener entre 5 y 10 letras y números.");
    expect(MENSAJE_CHASIS).toBe("Revisá el N.º de chasis: tiene que tener hasta 25 letras y números.");
    expect(MENSAJE_CHASIS).not.toMatch(/VIN/);
  });
});

describe("esBusquedaValida", () => {
  it("pide al menos 2 letras o números (sin contar espacios ni guiones), igual que la base", () => {
    expect(esBusquedaValida("ab")).toBe(true);
    expect(esBusquedaValida("a-b")).toBe(true);
    expect(esBusquedaValida("a")).toBe(false);
    expect(esBusquedaValida("á -")).toBe(false);
    expect(esBusquedaValida("  ")).toBe(false);
    expect(esBusquedaValida("")).toBe(false);
    expect(MENSAJE_BUSQUEDA_CORTA).toBe("Escribí al menos 2 letras o números.");
  });
  it("con 2 la base busca exacto; desde 3, también por parte", () => {
    expect(BUSQUEDA_MIN).toBe(2);
    expect(BUSQUEDA_PARCIAL_MIN).toBe(3);
  });
});

describe("textoIdentificacion", () => {
  it("patente formateada y chasis, lo que haya", () => {
    expect(textoIdentificacion("AB123CD", "8APXYZ123456")).toBe("Patente AB 123 CD · Chasis 8APXYZ123456");
    expect(textoIdentificacion("ABC123", null)).toBe("Patente ABC 123");
    expect(textoIdentificacion(null, "1234")).toBe("Chasis 1234");
    expect(textoIdentificacion(null, null)).toBe("");
  });
});

describe("mensajeRepetido", () => {
  const otro = { id: "v2", marca: "Ford", modelo: "Mustang", cliente: "Juan Pérez", cliente_id: "c2" };
  it("avisa en qué auto y de quién ya está cargada (no bloquea)", () => {
    expect(mensajeRepetido({ ...otro, patente: true, chasis: false })).toBe("Ojo: esta patente ya está cargada en Ford Mustang de Juan Pérez.");
    expect(mensajeRepetido({ ...otro, patente: false, chasis: true })).toBe("Ojo: este N.º de chasis ya está cargado en Ford Mustang de Juan Pérez.");
    expect(mensajeRepetido({ ...otro, patente: true, chasis: true })).toBe("Ojo: esta patente y este N.º de chasis ya están cargados en Ford Mustang de Juan Pérez.");
  });
});

describe("textoIdentificacionConstancia", () => {
  it("para la constancia y su PDF: «N.º de chasis», nunca VIN", () => {
    expect(textoIdentificacionConstancia("AB123CD", "8APXYZ123456")).toBe("patente AB 123 CD, N.º de chasis 8APXYZ123456");
    expect(textoIdentificacionConstancia(null, "1234")).toBe("N.º de chasis 1234");
    expect(textoIdentificacionConstancia("ABC123", null)).toBe("patente ABC 123");
    expect(textoIdentificacionConstancia(null, null)).toBe("");
  });
  it("el chasis llega tapado desde la base y se muestra así", () => {
    expect(textoIdentificacionConstancia("AB123CD", "…392124")).toBe("patente AB 123 CD, N.º de chasis …392124");
  });
});

describe("enmascararChasis", () => {
  it("deja los últimos 6 con «…» adelante (igual que constancia_publica)", () => {
    expect(enmascararChasis("1HGCM82633A004352")).toBe("…004352");
    expect(enmascararChasis("1234")).toBe("…1234");
    expect(enmascararChasis(null)).toBeNull();
  });
});

describe("auto ya cargado (al escribir la patente en un viaje)", () => {
  const auto = { id: "v1", marca: "Audi", modelo: "R8", cliente: "Juan Pérez", cliente_id: "c1", dominio: "AB123CD", vin: null };
  it("busca coincidencia exacta normalizada de patente o chasis", () => {
    expect(buscarAutoCargado([auto], { dominio: "ab 123 cd" })).toEqual(auto);
    expect(buscarAutoCargado([auto], { dominio: "ÁB-123-CD" })).toEqual(auto);
    expect(buscarAutoCargado([auto], { dominio: "AB123C" })).toBeNull();
    expect(buscarAutoCargado([{ ...auto, dominio: null, vin: "XYZ9" }], { chasis: "xyz-9" })).toMatchObject({ id: "v1" });
    expect(buscarAutoCargado([auto], {})).toBeNull();
  });
  it("prefiere el auto del mismo cliente", () => {
    const otro = { ...auto, id: "v2", cliente: "Ana", cliente_id: "c2" };
    expect(buscarAutoCargado([otro, auto], { dominio: "AB123CD" }, "c1")).toEqual(auto);
    expect(buscarAutoCargado([otro], { dominio: "AB123CD" }, "c1")).toEqual(otro);
  });
  it("mensajes: mismo cliente vs. otro cliente (avisa, no bloquea)", () => {
    expect(mensajeAutoCargado(auto, "c1")).toBe("Este auto ya viajó con vos: Audi R8 · AB 123 CD");
    expect(mensajeAutoCargado(auto, "c9")).toBe("Ojo: esta patente ya está cargada en Audi R8 de Juan Pérez");
    expect(mensajeAutoCargado({ ...auto, dominio: null, vin: "XYZ9" }, "c9")).toBe("Ojo: este N.º de chasis ya está cargado en Audi R8 de Juan Pérez");
  });
  it("nombre del auto con patente formateada para los botones", () => {
    expect(nombreAuto(auto)).toBe("Audi R8 · AB 123 CD");
    expect(nombreAuto({ ...auto, dominio: null })).toBe("Audi R8");
  });
});

describe("cambiosIdentificacion (corregir desde el detalle del viaje)", () => {
  const original = { dominio: "AB123CD", chasis: null };
  it("lo que no se tocó va como null (la base no lo pisa aunque otro lo haya cambiado)", () => {
    expect(cambiosIdentificacion(original, { dominio: "ab 123 cd", chasis: "" })).toEqual({ ok: true, dominio: null, chasis: null, cambia: false, cambiaExistente: false });
  });
  it("completar un dato vacío no es «cambiar uno existente»", () => {
    expect(cambiosIdentificacion(original, { dominio: "AB123CD", chasis: "xyz 9" })).toEqual({ ok: true, dominio: null, chasis: "XYZ9", cambia: true, cambiaExistente: false });
  });
  it("cambiar una patente que ya estaba", () => {
    expect(cambiosIdentificacion(original, { dominio: "AC456DE", chasis: "" })).toEqual({ ok: true, dominio: "AC456DE", chasis: null, cambia: true, cambiaExistente: true });
  });
  it("borrar un dato que estaba manda \"\"", () => {
    expect(cambiosIdentificacion(original, { dominio: " - ", chasis: "" })).toEqual({ ok: true, dominio: "", chasis: null, cambia: true, cambiaExistente: true });
  });
  it("valida antes de mandar", () => {
    expect(cambiosIdentificacion(original, { dominio: "AB1", chasis: "" })).toEqual({ ok: false, error: MENSAJE_PATENTE });
  });
  it("versión: lo que vio la pantalla, igual que version_identificacion() en la base", () => {
    expect(versionIdentificacion("AB123CD", null)).toBe("AB123CD|");
    expect(versionIdentificacion(null, "XYZ9")).toBe("|XYZ9");
    expect(versionIdentificacion(null, null)).toBe("|");
  });
});

describe("estaIdentificado", () => {
  it("alcanza con la patente o con el chasis", () => {
    expect(estaIdentificado({ dominio: "AB123CD", chasis: null })).toBe(true);
    expect(estaIdentificado({ dominio: null, chasis: "8AJBA3CD5K1234567" })).toBe(true);
    expect(estaIdentificado({ dominio: "AB123CD", chasis: "X" })).toBe(true);
  });
  it("sin ninguno de los dos (o vacíos) no está identificado", () => {
    expect(estaIdentificado({ dominio: null, chasis: null })).toBe(false);
    expect(estaIdentificado({ dominio: "", chasis: "" })).toBe(false);
    expect(estaIdentificado({})).toBe(false);
  });
});

describe("pendienteDeIdentificar (la misma regla que autos_sin_identificar)", () => {
  const sinDatos = { dominio: null, chasis: null, cancelado: false, fecha_entrega: null };
  it("sin datos, sin entregar y en un viaje activo: pendiente", () => {
    for (const estado of ["programado", "reprogramado", "en_retiro", "en_viaje"]) expect(pendienteDeIdentificar(sinDatos, estado)).toBe(true);
  });
  it("los ya entregados, los cancelados y los de viajes terminados o cancelados no cuentan", () => {
    expect(pendienteDeIdentificar({ ...sinDatos, fecha_entrega: "2026-11-21" }, "en_viaje")).toBe(false);
    expect(pendienteDeIdentificar({ ...sinDatos, cancelado: true }, "programado")).toBe(false);
    for (const estado of ["entregado", "cerrado", "cancelado"]) expect(pendienteDeIdentificar(sinDatos, estado)).toBe(false);
  });
  it("con patente o chasis no está pendiente", () => {
    expect(pendienteDeIdentificar({ ...sinDatos, dominio: "AB123CD" }, "programado")).toBe(false);
    expect(pendienteDeIdentificar({ ...sinDatos, chasis: "123" }, "programado")).toBe(false);
  });
});

describe("textos de la entrega 1b", () => {
  it("la ayuda pide el chasis a los 0 km (ya no dice «dejala vacía»)", () => {
    expect(AYUDA_PATENTE).toBe("Sin patente (0 km): cargá el N.º de chasis.");
  });
  it("singular y plural de los pendientes", () => {
    expect(textoSinIdentificar(1)).toBe("1 auto sin patente ni chasis");
    expect(textoSinIdentificar(3)).toBe("3 autos sin patente ni chasis");
  });
  it("aviso después de guardar y antes de entregar, en singular y plural", () => {
    expect(avisoQuedaronSinIdentificar(1)).toBe("1 auto quedó sin patente ni chasis: cargalo antes de entregarlo.");
    expect(avisoQuedaronSinIdentificar(2)).toBe("2 autos quedaron sin patente ni chasis: cargalos antes de entregarlos.");
    expect(avisoAlEntregar(2)).toBe("2 autos sin patente ni chasis: te lo vamos a pedir al entregar.");
  });
  it("error del formulario con el número de auto", () => {
    expect(mensajeFaltaIdentificacion(2)).toBe("Auto 2: cargá la patente o el N.º de chasis, o marcá «Lo completo después».");
  });
  it("el aviso al chofer de un chasis repetido no nombra a nadie", () => {
    expect(REPETIDO_CHOFER).not.toMatch(/ de [A-Z]/);
    expect(REPETIDO_CHOFER).toContain("la oficina lo revisa");
  });
  it("ningún texto dice «VIN»", () => {
    for (const t of [AYUDA_PATENTE, AVISO_CHASIS, REPETIDO_CHOFER, mensajeFaltaIdentificacion(1)]) expect(t).not.toMatch(/VIN/i);
  });
});

describe("avisoChasis", () => {
  it("avisa (sin bloquear) si no tiene 17", () => {
    expect(avisoChasis("ABC12345678")).toBe(AVISO_CHASIS);
    expect(avisoChasis("8AJ-BA3CD5-K12345678")).toBe(AVISO_CHASIS);
  });
  it("con 17 (contando sin guiones ni espacios) o vacío, nada", () => {
    expect(avisoChasis("8AJ BA3CD5 K1234567")).toBeNull();
    expect(avisoChasis("")).toBeNull();
    expect(avisoChasis(null)).toBeNull();
  });
});

describe("agruparChasis", () => {
  it("17 caracteres en grupos de 3, 6 y 8", () => {
    expect(agruparChasis("8AJBA3CD5K1234567")).toBe("8AJ BA3CD5 K1234567");
  });
  it("otro largo o enmascarado, tal cual", () => {
    expect(agruparChasis("ABC123")).toBe("ABC123");
    expect(agruparChasis("…234567")).toBe("…234567");
    expect(esChasisEnmascarado("…234567")).toBe(true);
    expect(esChasisEnmascarado("8AJBA3CD5K1234567")).toBe(false);
    expect(esChasisEnmascarado(null)).toBe(false);
  });
});

describe("mensajeYaCargado", () => {
  it("chasis: el enmascarado que quedó", () => {
    expect(mensajeYaCargado({ dominio: null, chasis: "…234567", ya_cargado_chasis: true })).toBe(
      "La oficina ya había cargado el N.º de chasis …234567. Quedó ese.",
    );
  });
  it("patente: con formato", () => {
    expect(mensajeYaCargado({ dominio: "AB123CD", chasis: null, ya_cargado_patente: true })).toBe(
      "La oficina ya había cargado la patente AB 123 CD. Quedó esa.",
    );
  });
});

describe("limpiarIdentificaciones (entrega con firma)", () => {
  it("sin nada, no carga nada", () => {
    expect(limpiarIdentificaciones(undefined, ["a"])).toEqual({ ok: true, lista: [] });
    expect(limpiarIdentificaciones({}, ["a"])).toEqual({ ok: true, lista: [] });
  });
  it("normaliza y deja solo los autos elegidos y con algo escrito", () => {
    const r = limpiarIdentificaciones(
      { a: { dominio: "ab 123 cd", chasis: "" }, b: { dominio: "", chasis: "" }, c: { chasis: "8ajba3cd5k1234567" }, otro: { dominio: "AA111AA" } },
      ["a", "b", "c"],
    );
    expect(r).toEqual({ ok: true, lista: [{ item: "a", dominio: "AB123CD", chasis: null }, { item: "c", dominio: null, chasis: "8AJBA3CD5K1234567" }] });
  });
  it("rechaza una patente mal escrita con el mensaje de siempre", () => {
    expect(limpiarIdentificaciones({ a: { dominio: "AB1" } }, ["a"])).toEqual({ ok: false, error: MENSAJE_PATENTE });
  });
  it("rechaza cualquier cosa que no sea un objeto", () => {
    expect(limpiarIdentificaciones("AB123CD", ["a"]).ok).toBe(false);
    expect(limpiarIdentificaciones([], ["a"]).ok).toBe(false);
  });
});

describe("bloqueoSinIdentificar", () => {
  it("nombra el auto", () => {
    expect(bloqueoSinIdentificar("Porsche 911")).toBe("Falta el N.º de chasis de Porsche 911. Cargalo arriba o destildalo para entregar los otros.");
    expect(bloqueoSinIdentificar(null)).toContain("de un auto.");
  });
});

describe("mensajeYaEstaba (entrega desde la app)", () => {
  it("reintento con el mismo dato: no avisa", () => {
    expect(mensajeYaEstaba({ dominio: null, chasis: "WP0ZZZ99ZTS392124" }, { dominio: null, chasis: "WP0ZZZ99ZTS392124" })).toBeNull();
  });
  it("lo cargaron mientras tanto con otro valor: avisa qué quedó", () => {
    expect(mensajeYaEstaba({ dominio: null, chasis: "WP0ZZZ99ZTS999999" }, { dominio: null, chasis: "WP0ZZZ99ZTS392124" })).toBe(
      "Este auto ya tenía el N.º de chasis WP0ZZZ99ZTS999999. Quedó así; si está mal, corregilo desde el viaje.",
    );
  });
  it("tenía patente y se escribió el chasis: no lo completa y lo dice", () => {
    expect(mensajeYaEstaba({ dominio: "AB123CD", chasis: null }, { dominio: null, chasis: "X1" })).toBe(
      "Este auto ya tenía la patente AB 123 CD. Quedó así; si está mal, corregilo desde el viaje.",
    );
  });
});

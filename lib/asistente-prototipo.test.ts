import { describe, expect, it } from "vitest";
import { muestraAsistente, normalizar, ORDENES, responder, sugerenciasPara, SUGERENCIAS } from "./asistente-prototipo";

const HOY = "2026-12-09"; // miércoles

describe("prototipo del asistente", () => {
  it("normaliza tildes, mayúsculas y signos", () => {
    expect(normalizar("¿Quién me PAGÓ esta semana?")).toBe("quien me pago esta semana");
  });

  it.each([
    ["¿Quién me debe más?", "deuda"],
    ["cuanto me falta cobrar", "deuda"],
    ["¿Qué viajes salen mañana?", "viajes"],
    ["está libre la amarok?", "viajes"],
    ["¿Quién me pagó esta semana?", "cobros"],
    ["cuánto gasté de gasoil en noviembre", "combustible"],
    ["cuando le toca el service al mosquito 2", "mantenimiento"],
    ["¿cuánto gané en noviembre?", "ganancia"],
    ["cuánto me debe Pérez", "ambiguo"],
    ["cuanto me debe perez autos", "perezAutos"],
    ["¿Cuánto me debe Pérez Hnos.?", "perezHnos"],
    ["¿va a llover mañana? el clima", "fueraDeTema"],
    ["hola", "noSe"],
    ["   ", "noSe"],
  ])("«%s» → %s", (pregunta, clave) => {
    expect(responder(pregunta).clave).toBe(clave);
  });

  it("las sugerencias y las opciones de cada respuesta tienen respuesta propia", () => {
    for (const s of SUGERENCIAS) expect(responder(s).clave).not.toBe("noSe");
    for (const op of responder("perez").opciones ?? []) expect(["perezAutos", "perezHnos"]).toContain(responder(op).clave);
  });

  it.each([
    ["/", "¿Quién me debe más?"],
    ["/viajes/123e4567-e89b-12d3-a456-426614174000", "¿Este viaje ya está cobrado?"],
    ["/viajes/nuevo", ORDENES[0]],
    ["/viajes", ORDENES[0]],
    ["/calendario", ORDENES[0]],
    ["/clientes/abc", "¿Cuánto me debe este cliente?"],
    ["/cobros", "¿Quién me pagó esta semana?"],
    ["/gastos", "¿Cuánto gasté en combustible este mes?"],
    ["/mantenimiento/unidad", "¿Cuánto gasté en combustible este mes?"],
  ])("en %s la primera sugerencia es «%s»", (ruta, primera) => {
    expect(sugerenciasPara(ruta)[0]).toBe(primera);
  });

  it("todas las sugerencias de todas las pantallas tienen respuesta propia", () => {
    for (const ruta of ["/", "/viajes/x", "/clientes/x", "/cobros", "/gastos", "/viajes"]) {
      for (const s of sugerenciasPara(ruta)) expect(responder(s).clave, s).not.toBe("noSe");
    }
  });

  it.each([
    "Cuando tengo que pagarle al chofer 1 al dia de hoy?",
    "¿Cuánto le debo al chofer?",
    "¿Cuánto le tengo que pagar a Juan?",
    "liquidación de los choferes",
  ])("pagarle a un chofer: «%s»", (p) => {
    expect(responder(p).clave).toBe("pagoChofer");
  });

  it("una palabra suelta no alcanza para contestar otra cosa: mejor «no sé»", () => {
    expect(responder("¿El chofer tiene licencia vigente?").clave).toBe("noSe");
    expect(responder("¿Qué chofer está en viaje?").clave).toBe("viajes");
  });

  describe("órdenes (opción A: reservar la unidad, con confirmación)", () => {
    it("si la unidad está ocupada, ofrece alternativas y cada una es una reserva para confirmar", () => {
      const r = responder("agendá viaje lunes 14 de dic con la camioneta a Bariloche", HOY);
      expect(r.clave).toBe("ocupada");
      expect(r.orden).toBeUndefined();
      expect(r.opciones).toHaveLength(3);
      for (const op of r.opciones ?? []) {
        const conf = responder(op, HOY);
        expect(conf.orden?.confirmar, op).toMatch(/^Reservar /);
        expect(conf.orden?.hecho, op).toContain("Falta completar");
        expect(conf.orden?.pedido?.destino, op).toBe("Bariloche");
      }
    });

    it("cada alternativa reserva lo que dice", () => {
      expect(responder("Reservar la Amarok del jueves 10/12 al domingo 13/12").clave).toBe("amarok10");
      expect(responder("Reservar la Amarok del miércoles 16/12 al sábado 19/12").clave).toBe("amarok16");
      expect(responder("Reservar el Mosquito 2 del lunes 14/12 al jueves 17/12").clave).toBe("mosquito14");
    });

    it("si está libre, va directo a la confirmación", () => {
      const r = responder(ORDENES[1], HOY);
      expect(r.orden?.detalle.map((d) => d.valor)).toEqual(["Amarok", "Mendoza", "lunes 21/12", "miércoles 23/12 (3 días)"]);
    });

    it("entiende órdenes improvisadas y pregunta lo que falta, de a una cosa", () => {
      // La de Gabi: sin unidad → pregunta con cuál, y cada opción ya es una orden completa
      const r = responder("Guarda viaje para mañana a salta", HOY);
      expect(r.clave).toBe("ordenUnidad");
      expect(r.opciones).toEqual([
        "Agendá un viaje a Salta el jueves 10/12 con la Amarok",
        "Agendá un viaje a Salta el jueves 10/12 con el Mosquito 1",
        "Agendá un viaje a Salta el jueves 10/12 con el Mosquito 2",
      ]);
      const conf = responder(r.opciones![0], HOY);
      expect(conf.orden?.detalle.map((d) => d.valor)).toEqual(["Amarok", "Salta", "jueves 10/12", "domingo 13/12 (4 días)"]);
    });

    it.each([
      ["cargame un viaje a Rosario el viernes con el camion 2", ["Mosquito 2", "Rosario", "viernes 11/12", "viernes 11/12 (en el día)"]],
      ["agendá viaje lunes 14 de dic con la camioneta a Bariloche", null],
      ["programá un viaje a Córdoba el 18/12 con el mosquito 1", ["Mosquito 1", "Córdoba", "viernes 18/12", "sábado 19/12 (2 días)"]],
      ["reservame la amarok pasado mañana para Mar del Plata", ["Amarok", "Mar del Plata", "viernes 11/12", "viernes 11/12 (en el día)"]],
      ["agendá un viaje a Villa Gesell el sábado con la amarok", ["Amarok", "Villa Gesell", "sábado 12/12", "domingo 13/12 (2 días)"]],
    ])("«%s»", (orden, detalle) => {
      const r = responder(orden, HOY);
      if (detalle) expect(r.orden?.detalle.map((d) => d.valor)).toEqual(detalle);
      else expect(r.clave).toBe("ocupada");
    });

    it("una orden sin verbo también es una orden (la de Gabi)", () => {
      const r = responder("Lunes que viene viaje a cordoba con amarok", HOY);
      expect(r.orden?.detalle.map((d) => d.valor)).toEqual(["Amarok", "Córdoba", "lunes 14/12", "martes 15/12 (2 días)"]);
      expect(responder("viaje a Rosario mañana", HOY).clave).toBe("ordenUnidad");
    });

    it("una pregunta con destino sigue siendo pregunta", () => {
      expect(responder("¿Qué viaje sale a Córdoba mañana?", HOY).orden).toBeUndefined();
      expect(responder("que viajes salen manana a cordoba", HOY).orden).toBeUndefined();
    });

    it("el camión es ambiguo: pregunta cuál de los dos", () => {
      const r = responder("agendá un viaje a Rosario mañana con el camión", HOY);
      expect(r.clave).toBe("ordenUnidad");
      expect(r.opciones).toHaveLength(2);
    });

    it("sin destino o sin fecha, lo pregunta", () => {
      expect(responder("agendá un viaje mañana con la amarok", HOY).clave).toBe("ordenDestino");
      const sinFecha = responder("agendá un viaje a Salta con la amarok", HOY);
      expect(sinFecha.clave).toBe("ordenFecha");
      expect(responder(sinFecha.opciones![0], HOY).orden).toBeDefined();
    });

    it("si el día y el número no coinciden, pregunta cuál vale", () => {
      const r = responder("agendá un viaje a Salta el lunes 15 con la amarok", HOY);
      expect(r.clave).toBe("ordenFecha");
      expect(r.resumen[0]).toBe("El 15 es martes. ¿Qué día sale?");
      expect(r.opciones).toEqual(["Agendá un viaje a Salta el martes 15/12 con la Amarok", "Agendá un viaje a Salta el lunes 14/12 con la Amarok"]);
    });

    it("una fecha ya pasada se toma del mes que viene", () => {
      expect(responder("agendá un viaje a Salta el 3 con la amarok", HOY).orden?.detalle[2].valor).toBe("domingo 03/01");
    });

    it("bloquear una unidad también es una orden con confirmación", () => {
      expect(responder("Bloqueá el Mosquito 1 el viernes", HOY).orden?.confirmar).toBe("Bloquear el Mosquito 1");
    });

    it("una pregunta no se confunde con una orden", () => {
      expect(responder("¿Está libre la Amarok?").clave).toBe("viajes");
      expect(responder("¿Cuántos viajes hizo la Amarok?").clave).toBe("viajes");
      expect(responder("¿Qué viajes salen mañana?").orden).toBeUndefined();
    });
  });

  it.each([
    ["/", true],
    ["/viajes", true],
    ["/viajes/abc", true],
    ["/clientes/abc", true],
    ["/cobros", true],
    ["/gastos", true],
    ["/mantenimiento/abc", true],
    ["/configuracion/tarifas", true],
    ["/viajes/nuevo", false],
    ["/viajes/abc/editar", false],
    ["/viajes/abc/entregar", false],
    ["/cobros/nuevo", false],
    ["/cobros/usar", false],
    ["/cobros/pagos/abc/anular", false],
    ["/calendario/bloquear", false],
    ["/calendario/bloqueos/abc", false],
    ["/configuracion/tarifas/abc", false],
    ["/configuracion/empresa", false],
    ["/mantenimiento/abc/plan", false],
    ["/mas/usuarios", false],
    ["/diseno/asistente", false],
  ])("ícono flotante en %s: %s", (ruta, muestra) => {
    expect(muestraAsistente(ruta)).toBe(muestra);
  });

  it("los montos vienen con formato argentino", () => {
    expect(responder("perez autos").resumen[0]).toContain("$ 1.850.000");
  });

  describe("faltas de ortografía", () => {
    const casos: [string, string][] = [
      ["Cuanto tengo que pagar a los chofores al dia de hoy?", "pagoChofer"],
      ["Cuanto tengo que pagar a los choferes al dia de hoy?", "pagoChofer"],
      ["cuanto le debo al chofre", "pagoChofer"],
      ["quien me deve mas", "deuda"],
      ["q viajes salen mañna", "viajes"],
      ["cuanto gaste en conbustible", "combustible"],
      ["cuando le toca el servise al mosquito 2", "mantenimiento"],
    ];
    it.each(casos)("«%s» → %s", (pregunta, clave) => {
      expect(responder(pregunta, HOY).clave).toBe(clave);
    });
    it("entiende órdenes con errores", () => {
      const r = responder("agenda viaje a barilche el lunes 21 con la amarck", HOY);
      expect(r.clave).toBe("reserva");
      expect(r.orden?.detalle.map((d) => d.valor).join(" ")).toMatch(/Bariloche/);
    });
    it("no inventa: lo que no se parece a nada sigue sin respuesta", () => {
      expect(responder("pasame la receta del asado", HOY).clave).toBe("fueraDeTema");
      expect(responder("hola como estas", HOY).clave).toBe("noSe");
    });
  });
});


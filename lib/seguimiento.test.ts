import { describe, expect, it } from "vitest";
import {
  type AutoSeguimiento,
  localidadPublica,
  patenteVisible,
  textoRecorrido,
  chasisVisible,
  clientesConSeguimiento,
  tituloEntregados,
  botonContacto,
  fechaCorta,
  linkSeguimiento,
  listaAutos,
  mensajeSeguimientoFicha,
  mensajeSeguimientoViaje,
  MENSAJE_CONTACTO,
  separarAutos,
  tarjetaAuto,
  textoActualizado,
  textoEnCamino,
  textoSinContacto,
} from "./seguimiento";

const HOY = "2026-12-22";
const auto = (x: Partial<AutoSeguimiento>): AutoSeguimiento => ({
  vehiculo: "Porsche 911 GT3",
  patente: "AB123CD",
  chasis: null,
  estado: "programado",
  salida: "2026-12-24",
  llegada: "2026-12-26",
  entregado: null,
  origen: "José C. Paz",
  destino: "Córdoba",
  constancia: null,
  ...x,
});

describe("fechaCorta", () => {
  it("«23/12» si es del año en curso (en Argentina)", () => {
    expect(fechaCorta("2026-12-23", HOY)).toBe("23/12");
    expect(fechaCorta("2026-01-05", HOY)).toBe("05/01");
  });
  it("con año si no es del año en curso: un entregado de diciembre visto en enero no se confunde", () => {
    expect(fechaCorta("2026-12-28", "2027-01-03")).toBe("28/12/2026");
    expect(fechaCorta("2027-01-02", HOY)).toBe("02/01/2027");
  });
});

describe("tarjetaAuto: estado → texto", () => {
  it("programado: «Programado», salida y llegada, con la aclaración de que es estimada", () => {
    const t = tarjetaAuto(auto({}), HOY, "Rovirosa", true);
    expect(t.chip).toEqual({ texto: "Programado", tono: "neutro" });
    expect(t.fecha).toBe("Sale el 24/12 · Llegada estimada: 26/12");
    expect(t.aclaracion).toBe(true);
    expect(t.acento).toBe("ninguno");
    expect(t.titulo).toBe("Porsche 911 GT3");
    expect(t.identificacion).toBe("Patente …3CD");
    expect(t.recorrido).toBe("José C. Paz → Córdoba");
  });
  it("en retiro: «Lo estamos retirando»; en viaje: «En viaje» (tono info)", () => {
    expect(tarjetaAuto(auto({ estado: "retirando" }), HOY, "R", true)).toMatchObject({ chip: { texto: "Lo estamos retirando", tono: "info" }, fecha: "Llegada estimada: 26/12", aclaracion: true });
    expect(tarjetaAuto(auto({ estado: "en_viaje" }), HOY, "R", true)).toMatchObject({ chip: { texto: "En viaje", tono: "info" }, fecha: "Llegada estimada: 26/12" });
  });
  it("entregado: «Entregado el 23/12» (éxito), sin línea de fecha ni aclaración", () => {
    const t = tarjetaAuto(auto({ estado: "entregado", entregado: "2026-12-20", llegada: "2026-12-18" }), HOY, "R", true);
    expect(t).toMatchObject({ chip: { texto: "Entregado el 20/12", tono: "exito" }, fecha: null, aclaracion: false, acento: "exito" });
  });
  it("reprogramado: «Nueva fecha» (advertencia) con la nueva salida", () => {
    const t = tarjetaAuto(auto({ estado: "reprogramado", salida: "2026-12-28", llegada: "2026-12-30" }), HOY, "R", true);
    expect(t).toMatchObject({ chip: { texto: "Nueva fecha", tono: "advertencia" }, fecha: "Nueva salida: 28/12 · Llegada estimada: 30/12", acento: "advertencia" });
  });
  it("sin llegada estimada: «a confirmar» y sin la aclaración", () => {
    expect(tarjetaAuto(auto({ llegada: null }), HOY, "R", true)).toMatchObject({ fecha: "Sale el 24/12 · Llegada estimada: a confirmar", aclaracion: false });
    expect(tarjetaAuto(auto({ estado: "en_viaje", llegada: null }), HOY, "R", true)).toMatchObject({ fecha: "Llegada estimada: a confirmar", aclaracion: false });
    expect(tarjetaAuto(auto({ estado: "reprogramado", llegada: null }), HOY, "R", true)).toMatchObject({ fecha: "Nueva salida: 24/12 · Llegada estimada: a confirmar" });
  });
  it("Demorado: llegada estimada pasada sin entregar, nunca «En viaje» con una fecha vieja", () => {
    for (const estado of ["programado", "retirando", "en_viaje", "reprogramado"] as const) {
      const t = tarjetaAuto(auto({ estado, salida: "2026-12-15", llegada: "2026-12-20" }), HOY, "Rovirosa", true);
      expect(t.chip, estado).toEqual({ texto: "Demorado", tono: "advertencia" });
      expect(t.fecha).toBe("Estaba estimada para el 20/12 y todavía no llegó. Para saber más, escribile a Rovirosa.");
      expect(t.aclaracion).toBe(false);
      expect(t.acento).toBe("advertencia");
    }
  });
  it("sin WhatsApp de la empresa: «comunicate con» en vez de «escribile a»", () => {
    expect(tarjetaAuto(auto({ estado: "en_viaje", llegada: "2026-12-20" }), HOY, "Rovirosa", false).fecha).toBe(
      "Estaba estimada para el 20/12 y todavía no llegó. Para saber más, comunicate con Rovirosa.",
    );
  });
  it("programado (o reprogramado) con la salida pasada y sin salir: Demorado, sin «Sale el» viejo", () => {
    for (const estado of ["programado", "reprogramado"] as const) {
      const t = tarjetaAuto(auto({ estado, salida: "2026-12-19", llegada: "2026-12-26" }), HOY, "Rovirosa", true);
      expect(t, estado).toMatchObject({ chip: { texto: "Demorado", tono: "advertencia" }, fecha: "Estaba previsto que saliera el 19/12. Para saber más, escribile a Rovirosa.", aclaracion: false, acento: "advertencia" });
    }
    expect(tarjetaAuto(auto({ salida: "2026-12-19", llegada: null }), HOY, "Rovirosa", false).fecha).toBe("Estaba previsto que saliera el 19/12. Para saber más, comunicate con Rovirosa.");
    // En retiro o en viaje ya salió: la salida pasada no es demora
    expect(tarjetaAuto(auto({ estado: "en_viaje", salida: "2026-12-19" }), HOY, "R", true).chip.texto).toBe("En viaje");
    // Sale hoy: todavía no es demora
    expect(tarjetaAuto(auto({ salida: HOY }), HOY, "R", true).chip.texto).toBe("Programado");
  });
  it("llegada estimada hoy todavía no es demora", () => {
    expect(tarjetaAuto(auto({ estado: "en_viaje", llegada: HOY }), HOY, "R", true).chip.texto).toBe("En viaje");
  });
  it("sin patente: chasis enmascarado; sin nada: no hay línea; sin marca ni modelo: «Tu auto»", () => {
    expect(tarjetaAuto(auto({ patente: null, chasis: "…392124" }), HOY, "R", true).identificacion).toBe("Chasis …392124");
    expect(tarjetaAuto(auto({ patente: null, chasis: null }), HOY, "R", true).identificacion).toBeNull();
    expect(tarjetaAuto(auto({ vehiculo: null }), HOY, "R", true).titulo).toBe("Tu auto");
  });
});

describe("chasisVisible (la misma regla que seguimiento_publico)", () => {
  it("los últimos 6; con 6 o menos, los últimos 3 (nunca entero); lo que ya viene enmascarado queda igual", () => {
    expect(chasisVisible("WP0ZZZ99ZTS392124")).toBe("…392124");
    expect(chasisVisible("AB12345")).toBe("…B12345");
    expect(chasisVisible("ABC1GT")).toBe("…1GT");
    expect(chasisVisible("1GT")).toBe("…1GT");
    expect(chasisVisible("…1GT")).toBe("…1GT");
    expect(tarjetaAuto(auto({ patente: null, chasis: "ABC1GT" }), HOY, "R", true).identificacion).toBe("Chasis …1GT");
  });
});

describe("localidadPublica (la misma regla que la base)", () => {
  it("1 parte → esa; 2 → la segunda; 3 o más → la penúltima", () => {
    expect(localidadPublica("José C. Paz")).toBe("José C. Paz");
    expect(localidadPublica("Av. del Libertador 15.000, San Isidro")).toBe("San Isidro");
    expect(localidadPublica("Juncal 1234, CABA, Buenos Aires")).toBe("CABA");
    expect(localidadPublica("  Córdoba , ")).toBe("Córdoba");
    expect(localidadPublica("Pilar, Buenos Aires, Argentina, ")).toBe("Buenos Aires");
  });
  it("con un número (una calle con su altura) o vacía: null", () => {
    expect(localidadPublica("Calle 5 123")).toBeNull();
    expect(localidadPublica("Ruta 8, Km 50")).toBeNull();
    expect(localidadPublica(",,")).toBeNull();
    expect(localidadPublica(null)).toBeNull();
  });
  it("ciudades con fecha en el nombre sí; cualquier otro número, no", () => {
    expect(localidadPublica("25 de Mayo")).toBe("25 de Mayo");
    expect(localidadPublica("Av. Colón 1234, 9 de Julio")).toBe("9 de Julio");
    expect(localidadPublica("30 de agosto")).toBe("30 de agosto");
    expect(localidadPublica("25 de Mayo 1234")).toBeNull();
    expect(localidadPublica("125 de Mayo")).toBeNull();
    expect(localidadPublica("25 de Mayonesa")).toBeNull();
    expect(localidadPublica("Villa 25 de Mayo")).toBe("Villa 25 de Mayo");
    expect(localidadPublica("25 DE MAYO")).toBe("25 DE MAYO");
    // Esquinas, calles y lotes con nombre de fecha, y fechas imposibles: no
    for (const t of ["25 de Mayo y Rivadavia", "Mitre y 9 de Julio", "Esquina 25 de Mayo", "Calle 25 de Mayo", "Av. 9 de Julio", "Lote 9 de Julio", "0 de Mayo", "99 de Julio"]) {
      expect(localidadPublica(t), t).toBeNull();
    }
  });
  it("recorrido: «A confirmar» si falta uno; sin ninguno, no hay línea", () => {
    expect(textoRecorrido("Av. del Libertador 15.000, San Isidro", "Córdoba")).toBe("San Isidro → Córdoba");
    expect(textoRecorrido(null, "Córdoba")).toBe("A confirmar → Córdoba");
    expect(textoRecorrido("Calle 5 123", null)).toBeNull();
    expect(tarjetaAuto(auto({ origen: null, destino: null }), HOY, "R", true).recorrido).toBeNull();
  });
});

describe("patenteVisible", () => {
  it("«…» y los últimos 3 de la patente normalizada; lo que ya viene enmascarado queda igual", () => {
    expect(patenteVisible("AB123CD")).toBe("…3CD");
    expect(patenteVisible("ab 123 cd")).toBe("…3CD");
    expect(patenteVisible("…3CD")).toBe("…3CD");
  });
});

describe("tituloEntregados", () => {
  it("«últimos 30 días»; con 1, «último día»", () => {
    expect(tituloEntregados(30)).toBe("Entregados (últimos 30 días)");
    expect(tituloEntregados(1)).toBe("Entregados (último día)");
  });
});

describe("clientesConSeguimiento (botón del viaje)", () => {
  const a = (cliente_id: string, x: Partial<{ cancelado: boolean; fecha_entrega: string | null }> = {}) => ({ cliente_id, cliente_nombre: `Cliente ${cliente_id}`, cancelado: false, fecha_entrega: null, ...x });
  const activos = new Set(["A", "B", "C"]);
  it("un renglón por cliente activo con algún auto que sale en su página", () => {
    expect(clientesConSeguimiento([a("A"), a("A"), a("B"), a("X")], "en_viaje", HOY, 30, activos)).toEqual([["A", "Cliente A"], ["B", "Cliente B"]]);
  });
  it("sin autos cancelados, ni viaje cancelado", () => {
    expect(clientesConSeguimiento([a("A", { cancelado: true }), a("B")], "programado", HOY, 30, activos)).toEqual([["B", "Cliente B"]]);
    expect(clientesConSeguimiento([a("A")], "cancelado", HOY, 30, activos)).toEqual([]);
  });
  it("entregados: solo si fue dentro de los días de la empresa (como la página)", () => {
    const autos = [a("A", { fecha_entrega: "2026-11-22" }), a("B", { fecha_entrega: "2026-11-21" }), a("C", { fecha_entrega: "2026-12-21" })];
    expect(clientesConSeguimiento(autos, "entregado", HOY, 30, activos)).toEqual([["A", "Cliente A"], ["C", "Cliente C"]]);
    expect(clientesConSeguimiento(autos, "cerrado", HOY, 1, activos)).toEqual([["C", "Cliente C"]]);
  });
  it("sin entregar en un viaje ya terminado no sale", () => {
    expect(clientesConSeguimiento([a("A")], "entregado", HOY, 30, activos)).toEqual([]);
  });
});

describe("separarAutos", () => {
  it("en camino por llegada (sin fecha al final, por salida) y entregados del más nuevo al más viejo", () => {
    const autos = [
      auto({ vehiculo: "sin fecha B", llegada: null, salida: "2026-12-30" }),
      auto({ vehiculo: "entregado viejo", estado: "entregado", entregado: "2026-12-01" }),
      auto({ vehiculo: "llega 28", llegada: "2026-12-28" }),
      auto({ vehiculo: "sin fecha A", llegada: null, salida: "2026-12-25" }),
      auto({ vehiculo: "entregado nuevo", estado: "entregado", entregado: "2026-12-21" }),
      auto({ vehiculo: "llega 24", llegada: "2026-12-24" }),
    ];
    const { enCamino, entregados } = separarAutos(autos);
    expect(enCamino.map((a) => a.vehiculo)).toEqual(["llega 24", "llega 28", "sin fecha A", "sin fecha B"]);
    expect(entregados.map((a) => a.vehiculo)).toEqual(["entregado nuevo", "entregado viejo"]);
  });
});

describe("textos de la página", () => {
  it("«Actualizado el 22/12 a las 14:32» en hora de Buenos Aires", () => {
    expect(textoActualizado(new Date("2026-12-22T17:32:00Z"))).toBe("Actualizado el 22/12 a las 14:32");
    expect(textoActualizado(new Date("2026-12-23T02:05:00Z"))).toBe("Actualizado el 22/12 a las 23:05");
  });
  it("«En camino (9)»", () => {
    expect(textoEnCamino(9)).toBe("En camino (9)");
  });
  it("botón de contacto con el WhatsApp de la empresa y el mensaje listo; sin número, no hay botón", () => {
    expect(botonContacto("Rovirosa", "5491164552139")).toEqual({
      texto: "Escribirle a Rovirosa",
      href: `https://wa.me/5491164552139?text=${encodeURIComponent(MENSAJE_CONTACTO)}`,
    });
    expect(MENSAJE_CONTACTO).toBe("Hola, te escribo por mis autos.");
    expect(botonContacto("Transportes Rovirosa e Hijos S.R.L.", "5491164552139")?.texto).toBe("Escribir por WhatsApp");
    expect(botonContacto("Transportes del Sur", "5491164552139")?.texto).toBe("Escribir por WhatsApp");
    expect(botonContacto("Transportes Norte", "5491164552139")?.texto).toBe("Escribirle a Transportes Norte");
    expect(botonContacto("Rovirosa", null)).toBeNull();
    expect(botonContacto("Rovirosa", "123")).toBeNull();
    expect(textoSinContacto("Rovirosa")).toBe("Si tenés dudas, comunicate con Rovirosa.");
  });
});

describe("mensajes de WhatsApp", () => {
  const link = linkSeguimiento("https://trakroad.com.ar", "ab".repeat(32));
  it("el link es /seguimiento/{token}", () => {
    expect(link).toBe(`https://trakroad.com.ar/seguimiento/${"ab".repeat(32)}`);
  });
  it("desde la ficha", () => {
    expect(mensajeSeguimientoFicha({ cliente: "Concesionaria Norte (ficticia)", empresa: "Rovirosa", link })).toBe(
      `Hola Concesionaria Norte, te paso el link para seguir tus autos con Rovirosa:\n${link}\n\nAhí ves en qué anda cada uno y la fecha estimada de entrega. Es el mismo link para todos tus viajes: guardalo.`,
    );
    expect(mensajeSeguimientoFicha({ cliente: "Juan Pérez", empresa: "Rovirosa", link, conSalidas: true })).toContain(
      "la fecha estimada de entrega, y las próximas salidas con lugar. Es el mismo link",
    );
  });
  it("desde el viaje, con los autos de ese cliente en el viaje", () => {
    expect(mensajeSeguimientoViaje({ cliente: "Juan Pérez", empresa: "Rovirosa", autos: ["Porsche 911", "Ferrari F40"], link })).toBe(
      `Hola Juan Pérez, podés seguir Porsche 911 y Ferrari F40 en este link:\n${link}\n\nEs el mismo para todos tus viajes con Rovirosa: guardalo.`,
    );
  });
  it("lista de autos: uno, dos o tres por nombre; más, o alguno sin nombre, por cantidad", () => {
    expect(listaAutos(["Porsche 911"])).toBe("tu Porsche 911");
    expect(listaAutos(["A", "B"])).toBe("A y B");
    expect(listaAutos(["A", "B", "C"])).toBe("A, B y C");
    expect(listaAutos(["A", "B", "C", "D"])).toBe("tus 4 autos");
    expect(listaAutos(["A", null])).toBe("tus 2 autos");
    expect(listaAutos([null])).toBe("tu auto");
    expect(listaAutos([])).toBe("tus autos");
  });
});

import { describe, expect, it } from "vitest";
import {
  type AutoSeguimiento,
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
    const t = tarjetaAuto(auto({}), HOY, "Rovirosa");
    expect(t.chip).toEqual({ texto: "Programado", tono: "neutro" });
    expect(t.fecha).toBe("Sale el 24/12 · Llegada estimada: 26/12");
    expect(t.aclaracion).toBe(true);
    expect(t.acento).toBe("ninguno");
    expect(t.titulo).toBe("Porsche 911 GT3");
    expect(t.identificacion).toBe("Patente AB 123 CD");
    expect(t.recorrido).toBe("José C. Paz → Córdoba");
  });
  it("en retiro: «Lo estamos retirando»; en viaje: «En viaje» (tono info)", () => {
    expect(tarjetaAuto(auto({ estado: "retirando" }), HOY, "R")).toMatchObject({ chip: { texto: "Lo estamos retirando", tono: "info" }, fecha: "Llegada estimada: 26/12", aclaracion: true });
    expect(tarjetaAuto(auto({ estado: "en_viaje" }), HOY, "R")).toMatchObject({ chip: { texto: "En viaje", tono: "info" }, fecha: "Llegada estimada: 26/12" });
  });
  it("entregado: «Entregado el 23/12» (éxito), sin línea de fecha ni aclaración", () => {
    const t = tarjetaAuto(auto({ estado: "entregado", entregado: "2026-12-20", llegada: "2026-12-18" }), HOY, "R");
    expect(t).toMatchObject({ chip: { texto: "Entregado el 20/12", tono: "exito" }, fecha: null, aclaracion: false, acento: "exito" });
  });
  it("reprogramado: «Nueva fecha» (advertencia) con la nueva salida", () => {
    const t = tarjetaAuto(auto({ estado: "reprogramado", salida: "2026-12-28", llegada: "2026-12-30" }), HOY, "R");
    expect(t).toMatchObject({ chip: { texto: "Nueva fecha", tono: "advertencia" }, fecha: "Nueva salida: 28/12 · Llegada estimada: 30/12", acento: "advertencia" });
  });
  it("sin llegada estimada: «a confirmar» y sin la aclaración", () => {
    expect(tarjetaAuto(auto({ llegada: null }), HOY, "R")).toMatchObject({ fecha: "Sale el 24/12 · Llegada estimada: a confirmar", aclaracion: false });
    expect(tarjetaAuto(auto({ estado: "en_viaje", llegada: null }), HOY, "R")).toMatchObject({ fecha: "Llegada estimada: a confirmar", aclaracion: false });
    expect(tarjetaAuto(auto({ estado: "reprogramado", llegada: null }), HOY, "R")).toMatchObject({ fecha: "Nueva salida: 24/12 · Llegada estimada: a confirmar" });
  });
  it("Demorado: llegada estimada pasada sin entregar, nunca «En viaje» con una fecha vieja", () => {
    for (const estado of ["programado", "retirando", "en_viaje", "reprogramado"] as const) {
      const t = tarjetaAuto(auto({ estado, salida: "2026-12-15", llegada: "2026-12-20" }), HOY, "Rovirosa");
      expect(t.chip, estado).toEqual({ texto: "Demorado", tono: "advertencia" });
      expect(t.fecha).toBe("Estaba estimada para el 20/12 y todavía no llegó. Para saber más, escribile a Rovirosa.");
      expect(t.aclaracion).toBe(false);
      expect(t.acento).toBe("advertencia");
    }
  });
  it("llegada estimada hoy todavía no es demora", () => {
    expect(tarjetaAuto(auto({ estado: "en_viaje", llegada: HOY }), HOY, "R").chip.texto).toBe("En viaje");
  });
  it("sin patente: chasis enmascarado; sin nada: no hay línea; sin marca ni modelo: «Tu auto»", () => {
    expect(tarjetaAuto(auto({ patente: null, chasis: "…392124" }), HOY, "R").identificacion).toBe("Chasis …392124");
    expect(tarjetaAuto(auto({ patente: null, chasis: null }), HOY, "R").identificacion).toBeNull();
    expect(tarjetaAuto(auto({ vehiculo: null }), HOY, "R").titulo).toBe("Tu auto");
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

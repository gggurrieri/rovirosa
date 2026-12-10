import { describe, expect, it } from "vitest";
import { pantallaSinIds, resumirAsistente, temaDe } from "./asistente-medicion";
import { responder } from "./asistente-prototipo";

describe("pantalla sin ids", () => {
  it.each([
    ["/", "/"],
    ["", "/"],
    ["/clientes", "/clientes"],
    ["/viajes/1cef86d6-4856-581b-85f9-4d7a3e198f16/entregar", "/viajes/[id]/entregar"],
    ["/clientes?q=Juan%20P%C3%A9rez", "/clientes"],
    ["/Viajes/12#arriba", "/viajes/[id]"],
    ["/clientes/juan.perez@mail.com", "/clientes/[id]"],
  ])("%s → %s", (ruta, pantalla) => {
    expect(pantallaSinIds(ruta)).toBe(pantalla);
  });

  it("cumple el formato que exige la base", () => {
    for (const r of ["/", "/a/b-c", "/viajes/" + "x".repeat(200)]) expect(pantallaSinIds(r)).toMatch(/^\/[a-z0-9/[\]-]{0,80}$/);
  });
});

describe("resumen del asistente", () => {
  it("agrupa por tema y calcula «no sé» y «me sirvió»", () => {
    const r = resumirAsistente({
      dias: 30,
      total: 10,
      personas: 2,
      no_se: 3,
      votos_si: 3,
      votos_no: 1,
      por_clave: [
        { clave: "noSe", n: 3, si: 0, no: 1 },
        { clave: "deuda", n: 4, si: 2, no: 0 },
        { clave: "perezAutos", n: 1, si: 1, no: 0 },
        { clave: "clienteNuevo", n: 2, si: 0, no: 0 },
      ],
      por_via: { escrito: 6, dictado: 4 },
      por_ruta: [{ ruta: "/", n: 10 }],
    });
    expect(r.pctNoSe).toBe(30);
    expect(r.pctSirvio).toBe(75);
    expect(r.temas[0]).toEqual({ tema: "Deudas y cobros", n: 5, si: 3, no: 0 });
    expect(r.temas.map((t) => t.tema)).toEqual(["Deudas y cobros", "No la entendió", "Crear un cliente"]);
    expect(r.vias).toEqual([
      { via: "Escrito", n: 6 },
      { via: "Dictado (voz)", n: 4 },
    ]);
  });

  it("sin consultas ni votos: sin porcentajes (no 0 %)", () => {
    const r = resumirAsistente({ dias: 30, total: 0, personas: 0, no_se: 0, votos_si: 0, votos_no: 0, por_clave: [], por_via: {}, por_ruta: [] });
    expect(r.pctNoSe).toBeNull();
    expect(r.pctSirvio).toBeNull();
  });

  it("todas las respuestas del prototipo tienen tema (ninguna cae en «Otras»)", () => {
    const preguntas = [
      "¿Quién me debe más?", "¿Qué viajes salen mañana?", "¿Quién me pagó esta semana?", "¿cuánto me debe Pérez?",
      "Agendá un viaje a Bariloche el lunes 14 con la Amarok", "Agendá un viaje", "Bloqueá el Mosquito 1 el viernes",
      "¿Cuánto gasté en combustible?", "¿Cuándo le toca el service?", "¿Cuánto gané?", "¿Cuánto le debo al chofer?",
      "¿Quién retira?", "¿Este viaje está cobrado?", "¿Este cliente me debe?", "¿Cuándo fue el último pago?",
      "¿Va a llover?", "Creá un cliente", "Creá un cliente Ana", "Creá un cliente Ana con celular 1164552139", "asdf",
    ];
    for (const p of preguntas) expect(temaDe(responder(p).clave), `${p} → ${responder(p).clave}`).not.toBe("Otras");
  });
});

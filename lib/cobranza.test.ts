import { describe, expect, it } from "vitest";
import { agruparPendientes, type FilaCobranza, linkLlamada, nombreEtapa, textoHecho, validarPlazos } from "./cobranza";
import { armarMensaje } from "./recordatorio";

const fila = (o: Partial<FilaCobranza>): FilaCobranza => ({
  cliente_id: "c",
  nombre: "Cliente",
  whatsapp: "5491155551234",
  dias: 10,
  etapa: 1,
  etapa_hecha: 0,
  pendiente: true,
  ultimo_en: null,
  saldo: { ARS: 100 },
  ...o,
});

describe("agruparPendientes", () => {
  it("separa recordatorios de llamadas y deja afuera lo hecho o lo que no toca", () => {
    const { recordar, llamar } = agruparPendientes([
      fila({ cliente_id: "a", etapa: 1 }),
      fila({ cliente_id: "b", etapa: 3 }),
      fila({ cliente_id: "c", etapa: 2, pendiente: false, etapa_hecha: 2 }),
      fila({ cliente_id: "d", etapa: 0, pendiente: false }),
    ]);
    expect(recordar.map((f) => f.cliente_id)).toEqual(["a"]);
    expect(llamar.map((f) => f.cliente_id)).toEqual(["b"]);
  });

  it("ordena por atraso y, a igual etapa, por plata (pesos y después dólares)", () => {
    const { recordar } = agruparPendientes([
      fila({ cliente_id: "chico", etapa: 1, saldo: { ARS: 100 } }),
      fila({ cliente_id: "firme", etapa: 2, saldo: { ARS: 1 } }),
      fila({ cliente_id: "grande", etapa: 1, saldo: { ARS: 900 } }),
      fila({ cliente_id: "dolares", etapa: 1, saldo: { ARS: 100, USD: 5 } }),
    ]);
    expect(recordar.map((f) => f.cliente_id)).toEqual(["firme", "grande", "dolares", "chico"]);
  });
});

describe("validarPlazos", () => {
  it("acepta plazos de menor a mayor", () => {
    expect(validarPlazos({ dias1: 7, dias2: 15, dias3: 30 })).toBeNull();
    expect(validarPlazos({ dias1: 0, dias2: 1, dias3: 365 })).toBeNull();
  });
  it("rechaza desordenados, iguales, fuera de rango o con decimales", () => {
    expect(validarPlazos({ dias1: 15, dias2: 7, dias3: 30 })).toMatch(/menor a mayor/);
    expect(validarPlazos({ dias1: 7, dias2: 7, dias3: 30 })).toMatch(/menor a mayor/);
    expect(validarPlazos({ dias1: -1, dias2: 7, dias3: 30 })).toMatch(/0 a 365/);
    expect(validarPlazos({ dias1: 7, dias2: 15, dias3: 400 })).toMatch(/0 a 365/);
    expect(validarPlazos({ dias1: 7.5, dias2: 15, dias3: 30 })).toMatch(/enteros/);
  });
});

describe("textos", () => {
  it("nombra cada etapa", () => {
    expect(nombreEtapa(1)).toBe("1.er recordatorio");
    expect(nombreEtapa(2)).toBe("2.º recordatorio");
    expect(nombreEtapa(3)).toBe("Para que llames vos");
    expect(textoHecho(0)).toBeNull();
    expect(textoHecho(3)).toBe("Ya lo llamaste");
  });
  it("arma el link para llamar", () => {
    expect(linkLlamada("5491155551234")).toBe("tel:+5491155551234");
    expect(linkLlamada(null)).toBeNull();
  });
});

describe("mensaje del 2.º recordatorio", () => {
  const audi = { vehiculo: "Audi R8", origen: "Buenos Aires", destino: "Rosario", fecha_entrega: "2026-11-11", moneda: "ARS" as const, saldo: 140000000 };
  it("sin texto propio, el 2.º sale más firme y pide fecha", () => {
    const texto = armarMensaje({ cliente: "Juan", empresa: "Rovirosa", autos: [audi], datosCobro: "Alias: x", etapa: 2 });
    expect(texto).toContain("te escribo de nuevo de Rovirosa");
    expect(texto).toContain("Todavía figura pendiente el saldo de $ 1.400.000");
    expect(texto).toContain("¿Me confirmás cuándo lo podés transferir?");
    expect(texto).toContain("Podés transferir a:\nAlias: x");
  });
  it("si la empresa cargó su texto, se usa ese", () => {
    expect(armarMensaje({ cliente: "Juan", empresa: "R", autos: [audi], datosCobro: null, plantilla: "Che {cliente}: {total}", etapa: 2 })).toBe("Che Juan: $ 1.400.000");
  });
});

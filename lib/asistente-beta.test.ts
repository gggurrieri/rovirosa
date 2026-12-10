import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atajoDe, responderBeta } from "./asistente-beta";
import { ORDENES, SUGERENCIAS } from "./asistente-prototipo";

const NUMERO = /\$|\d/;

describe("responderBeta", () => {
  it("con un tema conocido, ofrece la pantalla real sin datos", () => {
    const r = responderBeta("¿Quién me debe más?");
    expect(r.clave).toBe("deuda");
    expect(r.enlace).toEqual({ texto: "Ver cobros", href: "/cobros" });
    expect(r.filas).toBeUndefined();
  });

  it("lleva cada tema a su pantalla", () => {
    expect(responderBeta("¿Qué viajes salen mañana?").enlace?.href).toBe("/viajes");
    expect(responderBeta("¿cuánto gasté en gasoil?").enlace?.href).toBe("/gastos");
    expect(responderBeta("¿cuándo es el service del camión?").enlace?.href).toBe("/mantenimiento");
    expect(responderBeta("¿cuánto gané este mes?").enlace?.href).toBe("/metricas");
    expect(responderBeta("¿cuándo pagó la última vez?").enlace?.href).toBe("/clientes");
    expect(responderBeta(ORDENES[0]).enlace?.href).toBe("/viajes/nuevo");
    expect(responderBeta("Creá un cliente Tiberio con celular 11 6455-2139").enlace?.href).toBe("/clientes/nuevo");
  });

  it("si no la entiende, lo dice y no inventa", () => {
    const r = responderBeta("¿cuántos autos rojos llevé en 2025?");
    expect(r.clave).toBe("noSe");
    expect(r.enlace).toBeUndefined();
    expect(r.resumen.join(" ")).toContain("Todavía no sé contestar eso");
  });

  it("fuera de tema: lo dice", () => {
    const r = responderBeta("¿cómo está el dólar hoy?");
    expect(r.clave).toBe("fueraDeTema");
    expect(r.resumen[0]).toContain("solo sé de tus viajes");
  });

  it("nunca muestra montos, números ni datos de ejemplo", () => {
    for (const p of [...SUGERENCIAS, ...ORDENES, "¿cuánto me debe Pérez Autos?", "¿está libre la Amarok?", "hola"]) {
      const r = responderBeta(p);
      expect(r.resumen.join(" ")).not.toMatch(NUMERO);
      expect(r.filas ?? r.datos ?? r.orden ?? r.opciones ?? r.accion).toBeUndefined();
    }
  });

  it("los atajos van a pantallas que existen", () => {
    for (const clave of ["deuda", "ultimoPago", "clienteNuevo", "ordenFecha", "ocupada", "viajes", "combustible", "mantenimiento", "ganancia"]) {
      const a = atajoDe(clave);
      expect(a, clave).toBeDefined();
      expect(existsSync(`app/(app)${a!.href}/page.tsx`), a!.href).toBe(true);
    }
  });
});

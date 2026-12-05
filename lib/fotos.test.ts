import { describe, expect, it } from "vitest";
import {
  esJPEG,
  faltantes,
  limpiarUbicacion,
  linkMapa,
  medidaReducida,
  OBLIGATORIAS,
  ordenarFotos,
  textoFaltan,
  textoUbicacion,
  validarFoto,
} from "./fotos";

const jpeg = (n: number) => {
  const b = new Uint8Array(n);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const base = { id: "f0000000-0000-4000-8000-000000000001", item: "a0000000-0000-4000-8000-000000000001", momento: "retiro", angulo: "frente", nota: "", bytes: jpeg(150_000) };

describe("fotos obligatorias", () => {
  it("frente, trasera y tablero, en el orden de la vuelta al auto", () => {
    expect(OBLIGATORIAS).toEqual(["frente", "trasera", "tablero"]);
    expect(faltantes(["tablero", "lateral_izq"])).toEqual(["frente", "trasera"]);
    expect(faltantes(["frente", "trasera", "tablero", "dano"])).toEqual([]);
  });

  it("dice qué falta en castellano", () => {
    expect(textoFaltan(["tablero"])).toBe("Falta la foto de tablero");
    expect(textoFaltan(["frente", "trasera", "tablero"])).toBe("Faltan las fotos de frente, trasera y tablero");
    expect(textoFaltan([])).toBe("");
  });
});

describe("validarFoto", () => {
  it("acepta un JPEG de tamaño normal", () => {
    expect(validarFoto(base)).toBeNull();
  });

  it("rechaza lo que no es JPEG aunque diga serlo, vacíos y pesados", () => {
    const png = new Uint8Array(5000);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    expect(validarFoto({ ...base, bytes: png })).toMatch(/no es una foto/);
    expect(validarFoto({ ...base, bytes: jpeg(500) })).toMatch(/vacía/);
    expect(validarFoto({ ...base, bytes: jpeg(1_100_000) })).toMatch(/pesa demasiado/);
  });

  it("rechaza ids, momentos y ángulos inventados, y notas largas", () => {
    expect(validarFoto({ ...base, id: "1; drop table" })).toMatch(/identificar/);
    expect(validarFoto({ ...base, momento: "robo" })).toBe("Foto inválida.");
    expect(validarFoto({ ...base, angulo: "techo" })).toBe("Foto inválida.");
    expect(validarFoto({ ...base, angulo: "dano", nota: "x".repeat(201) })).toMatch(/muy larga/);
  });

  it("reconoce el comienzo de un JPEG", () => {
    expect(esJPEG(jpeg(10))).toBe(true);
    expect(esJPEG(new Uint8Array([0xff, 0xd8]))).toBe(false);
  });
});

describe("ubicación", () => {
  it("redondea a 5 decimales (≈ 1 m) y descarta lo imposible", () => {
    expect(limpiarUbicacion({ lat: -34.512345678, lng: -58.712345678, precision: 12.4 })).toEqual({ lat: -34.51235, lng: -58.71235, precision: 12 });
    expect(limpiarUbicacion({ lat: 95, lng: 0, precision: 5 })).toBeNull();
    expect(limpiarUbicacion({ lat: Number.NaN, lng: 0 })).toBeNull();
    expect(limpiarUbicacion(null)).toBeNull();
    expect(limpiarUbicacion({ lat: -34.5, lng: -58.7, precision: -1 })).toEqual({ lat: -34.5, lng: -58.7, precision: null });
  });

  it("texto con la precisión y aviso si es aproximada", () => {
    expect(textoUbicacion({ lat: null, precision_m: null })).toBe("Sin ubicación");
    expect(textoUbicacion({ lat: -34.5, precision_m: 12 })).toBe("Ubicación (± 12 m)");
    expect(textoUbicacion({ lat: -34.5, precision_m: 1200 })).toBe("Ubicación aproximada (± 1,2 km)");
  });

  it("link de Google Maps sin clave", () => {
    expect(linkMapa(-34.51235, -58.71235)).toBe("https://www.google.com/maps/search/?api=1&query=-34.51235,-58.71235");
  });
});

describe("medidaReducida", () => {
  it("achica el lado largo a 1280 px y no agranda", () => {
    expect(medidaReducida(4032, 3024)).toEqual({ ancho: 1280, alto: 960 });
    expect(medidaReducida(3024, 4032)).toEqual({ ancho: 960, alto: 1280 });
    expect(medidaReducida(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });
});

describe("ordenarFotos", () => {
  it("en el orden de la vuelta, con los daños al final", () => {
    const f = ordenarFotos([{ angulo: "dano" as const }, { angulo: "tablero" as const }, { angulo: "frente" as const }, { angulo: "trasera" as const }]);
    expect(f.map((x) => x.angulo)).toEqual(["frente", "trasera", "tablero", "dano"]);
  });
});

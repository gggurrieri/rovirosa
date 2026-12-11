import { describe, expect, it } from "vitest";
import { menuCerradoInicial, scriptMenu } from "./menu";

describe("menuCerradoInicial", () => {
  it("lo guardado manda, sea cual sea el ancho", () => {
    expect(menuCerradoInicial("cerrado", 1920)).toBe(true);
    expect(menuCerradoInicial("abierto", 1024)).toBe(false);
  });
  it("sin nada guardado: cerrado en notebooks chicas, abierto en pantallas anchas", () => {
    expect(menuCerradoInicial(null, 1100)).toBe(true);
    expect(menuCerradoInicial(null, 1279)).toBe(true);
    expect(menuCerradoInicial(null, 1280)).toBe(false);
  });
  it("un valor raro cuenta como nada guardado", () => {
    expect(menuCerradoInicial("cualquiera", 1440)).toBe(false);
  });
});

describe("scriptMenu", () => {
  it("lee la clave y no rompe si no hay almacenamiento", () => {
    const s = scriptMenu();
    expect(s).toContain('"trakroad.menu"');
    expect(s).toContain("try{");
    expect(s).toContain("1280");
  });
});

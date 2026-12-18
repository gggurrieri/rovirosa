import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLAVES_TEMAS, TEMAS, claveVoto, conDesde, desdeValido, esRobot, temaPorClave } from "./ayuda";

describe("temas de la ayuda", () => {
  it("son los mismos que acepta la base (temas_ayuda)", () => {
    const sql = readFileSync("supabase/migrations/20270112000000_ayuda_sin_login.sql", "utf8");
    const lista = /array\[([^\]]+)\]/.exec(sql)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1));
    expect([...(lista ?? [])].sort()).toEqual([...CLAVES_TEMAS].sort());
  });
  it("cada tema tiene claves válidas, pasos o instalar, y links internos", () => {
    for (const t of TEMAS) {
      expect(t.clave).toMatch(/^[a-z]{1,20}$/);
      expect(t.pasos.length > 0 || t.instalar).toBeTruthy();
      for (const a of t.acciones) expect(a.href).toMatch(/^\/[a-z]/);
      for (const a of t.acciones.filter((x) => x.href.startsWith("/ayuda/"))) expect(temaPorClave(a.href.split(/[/?]/)[2])).not.toBeNull();
    }
  });
});

describe("desde y voto", () => {
  it("desde inválido queda como directo", () => {
    expect(desdeValido("login")).toBe("login");
    expect(desdeValido("whatsapp")).toBe("directo");
    expect(desdeValido(undefined)).toBe("directo");
    expect(desdeValido(["login"])).toBe("directo");
  });
  it("conDesde solo agrega desde en links de la ayuda", () => {
    expect(conDesde("/ayuda/mail", "login")).toBe("/ayuda/mail?desde=login");
    expect(conDesde("/recuperar", "login")).toBe("/recuperar");
    expect(conDesde("/ayuda/mail", "directo")).toBe("/ayuda/mail");
  });
  it("la clave del voto tiene que ser un uuid", () => {
    expect(claveVoto("0b8f8c1e-2b1a-4c3d-9e8f-1a2b3c4d5e6f")).not.toBeNull();
    expect(claveVoto("1; drop table")).toBeNull();
    expect(claveVoto(null)).toBeNull();
  });
});

describe("robots", () => {
  it("no cuenta robots ni vistas previas; sí celulares", () => {
    expect(esRobot("WhatsApp/2.23.20.0")).toBe(true);
    expect(esRobot("Googlebot/2.1")).toBe(true);
    expect(esRobot(null)).toBe(true);
    expect(esRobot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toBe(false);
  });
});

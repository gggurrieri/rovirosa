import { describe, expect, it } from "vitest";
import { EDAD_MAXIMA_DESAFIO_MS, desafioUsable, scriptDesafio } from "./desafio-llave";

const desafio = { challenge_id: "c1", expires_at: 1, options: { challenge: "abc" } };

describe("desafioUsable", () => {
  it("acepta un desafío pedido hace poco", () => {
    expect(desafioUsable(desafio, 1500)).toBe(true);
  });
  it("rechaza uno viejo (la pantalla de bloqueo quedó abierta un rato): se pide otro", () => {
    expect(desafioUsable(desafio, EDAD_MAXIMA_DESAFIO_MS)).toBe(false);
    expect(desafioUsable(desafio, -5)).toBe(false);
  });
  it("rechaza respuestas raras o vacías (sin señal, error de Supabase)", () => {
    expect(desafioUsable(null, 0)).toBe(false);
    expect(desafioUsable({ code: "error" }, 0)).toBe(false);
    expect(desafioUsable({ challenge_id: "c", options: {} }, 0)).toBe(false);
  });
});

describe("scriptDesafio", () => {
  const URL = "https://abc.supabase.co";
  it("pide el desafío solo si la página quedó bloqueada", () => {
    const pedidos: string[] = [];
    const ventana: Record<string, unknown> = { PublicKeyCredential: {}, fetch: (u: string) => (pedidos.push(u), Promise.resolve({ ok: true, json: () => ({}) })) };
    const correr = (bloqueado: boolean) =>
      new Function("window", "document", "fetch", scriptDesafio(URL, "clave.publica", true))(ventana, { documentElement: { dataset: bloqueado ? { bloqueado: "1" } : {} } }, ventana.fetch);
    correr(false);
    expect(pedidos).toEqual([]);
    correr(true);
    expect(pedidos).toEqual([`${URL}/auth/v1/passkeys/authentication/options`]);
    expect(ventana.__trDesafio).toBeTruthy();
  });
  it("no arma el script con una URL o clave que podría romper el <script>", () => {
    expect(scriptDesafio("https://x.co/</script><script>alert(1)", "k", false)).toBe("");
    expect(scriptDesafio(URL, "k\"</script>", false)).toBe("");
  });
  it("sin llaves de acceso en el navegador no pide nada", () => {
    const pedidos: string[] = [];
    const ventana = { fetch: (u: string) => (pedidos.push(u), Promise.resolve({ ok: true })) };
    new Function("window", "document", "fetch", scriptDesafio(URL, "k", false))(ventana, { documentElement: { dataset: {} } }, ventana.fetch);
    expect(pedidos).toEqual([]);
  });
});

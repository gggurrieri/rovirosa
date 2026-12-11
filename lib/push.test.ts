import { describe, expect, it } from "vitest";
import { enviarNotificacion, enviarTodas, type Enviar, type NotificacionPendiente } from "./push";

const sub = (id: string, endpoint = `https://fcm.googleapis.com/fcm/send/${id}`) => ({ id, endpoint, p256dh: "p".repeat(80), auth: "a".repeat(22) });
const resumen = (subs = [sub("s1")]): NotificacionPendiente => ({
  id: "n1",
  tipo: "resumen_cobros",
  datos: { clientes: 2, vencidos: 1, montos: { ARS: 100000 } },
  url: "/cobros",
  suscripciones: subs,
});
const fallaCon = (status: number) => Object.assign(new Error("x"), { statusCode: status });

describe("enviarNotificacion", () => {
  it("manda el texto armado a cada dispositivo", async () => {
    const enviados: { endpoint: string; cuerpo: string }[] = [];
    const enviar: Enviar = async (s, cuerpo) => void enviados.push({ endpoint: s.endpoint, cuerpo });
    const r = await enviarNotificacion(resumen([sub("s1"), sub("s2")]), enviar);
    expect(r).toEqual({ id: "n1", ok: true, error: null, bajas: [] });
    expect(enviados).toHaveLength(2);
    expect(JSON.parse(enviados[0].cuerpo)).toEqual({ titulo: "💸 Cobros pendientes", cuerpo: "Te deben $ 1.000 de 2 clientes · 1 vencido", url: "/cobros", tag: "resumen_cobros" });
  });

  it("sale bien si llegó a uno; los borrados (404/410) se dan de baja", async () => {
    const enviar: Enviar = async (s) => {
      if (s.endpoint.endsWith("s1")) throw fallaCon(410);
      if (s.endpoint.endsWith("s2")) throw fallaCon(404);
    };
    const r = await enviarNotificacion(resumen([sub("s1"), sub("s2"), sub("s3")]), enviar);
    expect(r).toEqual({ id: "n1", ok: true, error: null, bajas: ["s1", "s2"] });
  });

  it("si no llegó a ninguno, devuelve el error sin datos y no da de baja por un error pasajero", async () => {
    const r = await enviarNotificacion(resumen(), async () => {
      throw fallaCon(500);
    });
    expect(r).toEqual({ id: "n1", ok: false, error: "push 500", bajas: [] });
  });

  it("nunca manda a direcciones fuera de los servicios de push conocidos", async () => {
    let llamadas = 0;
    const r = await enviarNotificacion(resumen([sub("s1", "https://atacante.com/x")]), async () => void llamadas++);
    expect(llamadas).toBe(0);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("sin dispositivos");
  });

  it("con datos raros no manda nada", async () => {
    let llamadas = 0;
    const r = await enviarNotificacion({ ...resumen(), datos: { clientes: "muchos" } }, async () => void llamadas++);
    expect(llamadas).toBe(0);
    expect(r.error).toBe("datos inválidos");
    const r2 = await enviarNotificacion({ ...resumen(), url: "https://otro.com" }, async () => void llamadas++);
    expect(r2.error).toBe("datos inválidos");
  });

  it("sin dispositivos (null) no rompe", async () => {
    const r = await enviarNotificacion({ ...resumen(), suscripciones: null }, async () => {});
    expect(r).toEqual({ id: "n1", ok: false, error: "sin dispositivos", bajas: [] });
  });
});

describe("enviarTodas", () => {
  it("manda todas en tandas y conserva el orden", async () => {
    let enVuelo = 0;
    let maximo = 0;
    const enviar: Enviar = async () => {
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((r) => setTimeout(r, 1));
      enVuelo--;
    };
    const ns = Array.from({ length: 7 }, (_, i) => ({ ...resumen(), id: `n${i}` }));
    const r = await enviarTodas(ns, enviar, 3);
    expect(r.map((x) => x.id)).toEqual(ns.map((n) => n.id));
    expect(r.every((x) => x.ok)).toBe(true);
    expect(maximo).toBeLessThanOrEqual(3);
  });

  it("no arranca otra tanda pasada la hora límite", async () => {
    let reloj = 0;
    const enviar: Enviar = async () => {
      reloj += 10;
    };
    const ns = Array.from({ length: 6 }, (_, i) => ({ ...resumen(), id: `n${i}` }));
    const r = await enviarTodas(ns, enviar, 2, 15, () => reloj);
    expect(r.map((x) => x.id)).toEqual(["n0", "n1"]); // la primera tanda ya pasó la hora
  });
});

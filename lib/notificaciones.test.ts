import { describe, expect, it } from "vitest";
import { contenidoPush, ejemplos, enSilencio, llegaConSilencio, endpointPermitido, soportePush, suscripcionVencida, textoProximoViaje, textoResumenCobros } from "./notificaciones";

describe("textoResumenCobros", () => {
  it("arma el resumen con plata, clientes y vencidos", () => {
    expect(textoResumenCobros({ clientes: 3, vencidos: 1, montos: { ARS: 460000000 } })).toEqual({
      titulo: "💸 Cobros pendientes",
      cuerpo: "Te deben $ 4.600.000 de 3 clientes · 1 vencido",
    });
  });
  it("singular, sin vencidos y con dólares", () => {
    expect(textoResumenCobros({ clientes: 1, vencidos: 0, montos: { ARS: 100000, USD: 300000 } }).cuerpo).toBe("Te deben $ 1.000 y US$ 3.000 de 1 cliente");
    expect(textoResumenCobros({ clientes: 2, vencidos: 2, montos: { USD: 150 } }).cuerpo).toBe("Te deben US$ 2 de 2 clientes · 2 vencidos");
  });
  it("redondea a pesos (sin centavos)", () => {
    expect(textoResumenCobros({ clientes: 1, vencidos: 0, montos: { ARS: 125000049 } }).cuerpo).toBe("Te deben $ 1.250.000 de 1 cliente");
  });
  it("sin montos (ocultos o en cero) no muestra plata", () => {
    const oculto = textoResumenCobros({ clientes: 3, vencidos: 1 });
    expect(oculto.cuerpo).toBe("Tenés cobros pendientes de 3 clientes · 1 vencido");
    expect(oculto.cuerpo).not.toContain("$");
    expect(textoResumenCobros({ clientes: 1, vencidos: 0, montos: { ARS: 0 } }).cuerpo).not.toContain("$");
  });
  it("rechaza datos raros", () => {
    expect(() => textoResumenCobros({ clientes: -1 })).toThrow();
    expect(() => textoResumenCobros({ clientes: 1, montos: { EUR: 5 } })).toThrow();
    expect(() => textoResumenCobros({ clientes: 1, montos: { ARS: 1.5 } })).toThrow();
  });
});

describe("textoProximoViaje", () => {
  const v12 = { numero: 12, origen: "Buenos Aires", destino: "Rosario", unidad: "Mosquito 1", autos: 3 };
  it("un viaje", () => {
    expect(textoProximoViaje({ viajes: [v12] })).toEqual({ titulo: "🚛 Mañana sale el viaje #12", cuerpo: "Buenos Aires → Rosario · Mosquito 1 · 3 autos" });
  });
  it("sin unidad y un solo auto", () => {
    expect(textoProximoViaje({ viajes: [{ ...v12, unidad: null, autos: 1 }] }).cuerpo).toBe("Buenos Aires → Rosario · Sin unidad asignada · 1 auto");
  });
  it("varios viajes en una sola notificación", () => {
    const v13 = { ...v12, numero: 13, origen: "Córdoba", destino: "Salta" };
    expect(textoProximoViaje({ viajes: [v12, v13] })).toEqual({ titulo: "🚛 Mañana salen 2 viajes", cuerpo: "#12 Buenos Aires → Rosario y #13 Córdoba → Salta" });
    expect(textoProximoViaje({ viajes: [v12, v13, { ...v12, numero: 14 }] }).cuerpo).toBe("#12 Buenos Aires → Rosario, #13 Córdoba → Salta y 1 más");
  });
});

describe("contenidoPush", () => {
  it("arma el contenido con la url y una etiqueta por tipo (la nueva reemplaza a la vieja)", () => {
    expect(contenidoPush({ tipo: "resumen_cobros", datos: { clientes: 1, vencidos: 0 }, url: "/cobros" })).toMatchObject({ url: "/cobros", tag: "resumen_cobros" });
    expect(contenidoPush({ tipo: "prueba", datos: {}, url: "/mas/notificaciones" })?.cuerpo).toContain("andan");
  });
  it("no manda nada con datos rotos, tipo desconocido o una url de afuera", () => {
    expect(contenidoPush({ tipo: "proximo_viaje", datos: { viajes: [] }, url: "/calendario" })).toBeNull();
    expect(contenidoPush({ tipo: "otro", datos: {}, url: "/cobros" })).toBeNull();
    expect(contenidoPush({ tipo: "prueba", datos: {}, url: "https://otro.com" })).toBeNull();
    expect(contenidoPush({ tipo: "prueba", datos: {}, url: "//otro.com" })).toBeNull();
  });
});

describe("endpointPermitido", () => {
  it("solo servicios de push conocidos, con https", () => {
    expect(endpointPermitido("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(endpointPermitido("https://web.push.apple.com/QK7abc")).toBe(true);
    expect(endpointPermitido("https://wns2-bl2p.notify.windows.com/w/?token=x")).toBe(true);
    expect(endpointPermitido("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(endpointPermitido("https://fcm.googleapis.com.atacante.com/x")).toBe(false);
    expect(endpointPermitido("https://169.254.169.254/latest")).toBe(false);
  });
});

describe("varios", () => {
  it("404 y 410: el navegador borró la suscripción", () => {
    expect(suscripcionVencida(410)).toBe(true);
    expect(suscripcionVencida(404)).toBe(true);
    expect(suscripcionVencida(500)).toBe(false);
    expect(suscripcionVencida(undefined)).toBe(false);
  });
  it("iPhone sin instalar, sin soporte o listo", () => {
    expect(soportePush({ tienePush: false, esIOS: true, instalada: false })).toBe("iphone_sin_instalar");
    expect(soportePush({ tienePush: true, esIOS: true, instalada: true })).toBe("si");
    expect(soportePush({ tienePush: false, esIOS: false, instalada: false })).toBe("no");
  });
  it("los ejemplos sin montos no tienen plata", () => {
    expect(ejemplos(true).resumen.cuerpo).not.toContain("$");
    expect(ejemplos(false).resumen.cuerpo).toContain("$ 4.600.000");
  });
});

describe("casos de QA", () => {
  it("un origen con coma no rompe la lista de viajes", () => {
    const v = (numero: number, origen: string) => ({ numero, origen, destino: "Rosario", unidad: null, autos: 1 });
    expect(textoProximoViaje({ viajes: [v(1, "José C. Paz, Bs. As."), v(2, "Pilar")] }).cuerpo).toBe("#1 José C. Paz, Bs. As. → Rosario y #2 Pilar → Rosario");
  });
  it("un saldo de centavos no dice «$ 0»", () => {
    expect(textoResumenCobros({ clientes: 1, montos: { USD: 49 } }).cuerpo).toBe("Tenés cobros pendientes de 1 cliente");
    expect(textoResumenCobros({ clientes: 1, montos: { ARS: 49, USD: 10000 } }).cuerpo).toBe("Te deben US$ 100 de 1 cliente");
  });
  it("silencio como en la base", () => {
    expect(enSilencio(23, 22, 8)).toBe(true);
    expect(enSilencio(7, 22, 8)).toBe(true);
    expect(enSilencio(8, 22, 8)).toBe(false);
    expect(enSilencio(12, 5, 5)).toBe(false);
    expect(enSilencio(13, 12, 14)).toBe(true);
  });
  it("avisa si el silencio tapa el aviso todo el día", () => {
    expect(llegaConSilencio(19, 22, 8)).toBe(true);
    expect(llegaConSilencio(19, 18, 8)).toBe(false);
    expect(llegaConSilencio(9, 9, 12)).toBe(true); // llega a las 12
    expect(llegaConSilencio(9, 0, 0)).toBe(true);
  });
});

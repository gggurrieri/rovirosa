import { describe, expect, it } from "vitest";
import {
  contenidoPush,
  ejemplos,
  enSilencio,
  llegaConSilencio,
  endpointPermitido,
  soportePush,
  suscripcionVencida,
  textoEntregas,
  textoMantenimiento,
  textoPagos,
  textoPedidosLugar,
  PREFERENCIAS_POR_DEFECTO,
  textoProximoViaje,
  textoResumenCobros,
  textoViajeAgregado,
} from "./notificaciones";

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
    expect(textoProximoViaje({ viajes: [v12] })).toEqual({ titulo: "🚛 Mañana sale el viaje V-0012", cuerpo: "Buenos Aires → Rosario · Mosquito 1 · 3 autos" });
  });
  it("sin unidad y un solo auto", () => {
    expect(textoProximoViaje({ viajes: [{ ...v12, unidad: null, autos: 1 }] }).cuerpo).toBe("Buenos Aires → Rosario · Sin unidad asignada · 1 auto");
  });
  it("varios viajes en una sola notificación", () => {
    const v13 = { ...v12, numero: 13, origen: "Córdoba", destino: "Salta" };
    expect(textoProximoViaje({ viajes: [v12, v13] })).toEqual({ titulo: "🚛 Mañana salen 2 viajes", cuerpo: "V-0012 Buenos Aires → Rosario y V-0013 Córdoba → Salta" });
    expect(textoProximoViaje({ viajes: [v12, v13, { ...v12, numero: 14 }] }).cuerpo).toBe("V-0012 Buenos Aires → Rosario, V-0013 Córdoba → Salta y 1 más");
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
    expect(textoProximoViaje({ viajes: [v(1, "José C. Paz, Bs. As."), v(2, "Pilar")] }).cuerpo).toBe("V-0001 José C. Paz, Bs. As. → Rosario y V-0002 Pilar → Rosario");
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

describe("textoPagos", () => {
  it("un pago con monto", () => {
    expect(textoPagos({ pagos: [{ cliente: "Juan Pérez", monto: 125000000, moneda: "ARS" }] })).toEqual({ titulo: "💵 Entró un pago", cuerpo: "$ 1.250.000 de Juan Pérez" });
  });
  it("un pago sin monto (montos ocultos)", () => {
    const t = textoPagos({ pagos: [{ cliente: "Juan Pérez" }] });
    expect(t).toEqual({ titulo: "💵 Entró un pago", cuerpo: "De Juan Pérez" });
  });
  it("varios pagos: suma por moneda y clientes sin repetir", () => {
    const t = textoPagos({
      pagos: [
        { cliente: "Juan Pérez", monto: 100000000, moneda: "ARS" },
        { cliente: "Juan Pérez", monto: 30000000, moneda: "ARS" },
        { cliente: "Ana Gómez", monto: 50000, moneda: "USD" },
      ],
    });
    expect(t).toEqual({ titulo: "💵 Entraron 3 pagos", cuerpo: "$ 1.300.000 y US$ 500 de Juan Pérez y Ana Gómez" });
    expect(textoPagos({ pagos: [{ cliente: "A" }, { cliente: "B" }, { cliente: "C" }, { cliente: "D" }] }).cuerpo).toBe("De A, B y 2 más");
  });
  it("sin montos no hay plata en el texto", () => {
    expect(textoPagos({ pagos: [{ cliente: "A" }, { cliente: "B" }] }).cuerpo).not.toContain("$");
  });
  it("nombres muy largos se cortan", () => {
    expect(textoPagos({ pagos: [{ cliente: "X".repeat(80) }] }).cuerpo.length).toBeLessThan(50);
  });
  it("sin pagos (todos anulados) no hay aviso", () => {
    expect(() => textoPagos({ pagos: [] })).toThrow();
  });
});

describe("textoEntregas", () => {
  const focus = { dominio: "AB123CD", marca: "Ford", modelo: "Focus" };
  it("un auto de un viaje", () => {
    expect(textoEntregas({ entregas: [{ viaje: 12, autos: [focus] }] })).toEqual({ titulo: "✅ Viaje V-0012: auto entregado", cuerpo: "Mandale la constancia al cliente · AB123CD · Ford Focus" });
  });
  it("sin patente usa marca y modelo", () => {
    expect(textoEntregas({ entregas: [{ viaje: 12, autos: [{ dominio: null, marca: "Ford", modelo: "Focus" }] }] }).cuerpo).toBe("Mandale la constancia al cliente · Ford Focus");
  });
  it("varios autos de un viaje", () => {
    const autos = [focus, { ...focus, dominio: "AC456EF" }, { ...focus, dominio: "AD789GH" }];
    expect(textoEntregas({ entregas: [{ viaje: 12, autos }] })).toEqual({ titulo: "✅ Viaje V-0012: 3 autos entregados", cuerpo: "Mandale la constancia al cliente · AB123CD, AC456EF y 1 más" });
  });
  it("varios viajes", () => {
    expect(textoEntregas({ entregas: [{ viaje: 12, autos: [focus, focus] }, { viaje: 13, autos: [focus] }] })).toEqual({ titulo: "✅ 3 autos entregados", cuerpo: "Mandales las constancias a los clientes · Viajes V-0012 y V-0013" });
  });
  it("si ya se mandaron todas las constancias, no pide mandarlas", () => {
    expect(textoEntregas({ entregas: [{ viaje: 12, autos: [focus] }], mandadas: true })).toEqual({ titulo: "✅ Viaje V-0012: auto entregado", cuerpo: "AB123CD · Ford Focus" });
    expect(textoEntregas({ entregas: [{ viaje: 12, autos: [focus] }, { viaje: 13, autos: [focus] }], mandadas: true }).cuerpo).toBe("Viajes V-0012 y V-0013");
  });
  it("tocarlo lleva a las constancias del viaje (un solo viaje); varios viajes, a Viajes filtrado", () => {
    const id = "6d17062f-b680-5151-905c-f9ce98f3fb0e";
    const datos = { entregas: [{ viaje: 12, autos: [focus] }] };
    expect(contenidoPush({ id: "n", tipo: "auto_entregado", datos, url: `/viajes/${id}` })?.url).toBe(`/viajes/${id}#constancias`);
    expect(contenidoPush({ id: "n", tipo: "auto_entregado", datos, url: "/viajes" })?.url).toBe("/viajes?falta=constancia");
    expect(contenidoPush({ id: "n", tipo: "auto_entregado", datos: { ...datos, mandadas: true }, url: "/viajes" })?.url).toBe("/viajes");
    // Solo las entregas: los otros avisos que van a un viaje no cambian
    expect(contenidoPush({ id: "n", tipo: "viaje_agregado", datos: { viajes: [{ numero: 1, origen: "A", destino: "B", autos: 1 }] }, url: `/viajes/${id}` })?.url).toBe(`/viajes/${id}`);
  });
  it("nunca lleva datos de quien recibe aunque vengan", () => {
    const t = textoEntregas({ entregas: [{ viaje: 12, autos: [focus], receptor_nombre: "Ana Gómez", receptor_dni: "27888999" }] });
    expect(JSON.stringify(t)).not.toMatch(/Ana|27888999/);
  });
});

describe("textoViajeAgregado", () => {
  const v13 = { numero: 13, origen: "Córdoba", destino: "Mendoza", unidad: "Mosquito 2", autos: 1 };
  it("uno", () => {
    expect(textoViajeAgregado({ viajes: [v13] })).toEqual({ titulo: "🚛 Se agregó un viaje para mañana", cuerpo: "V-0013 Córdoba → Mendoza · Mosquito 2 · 1 auto" });
  });
  it("varios", () => {
    expect(textoViajeAgregado({ viajes: [v13, { ...v13, numero: 14, origen: "Pilar" }] })).toEqual({
      titulo: "🚛 Se agregaron 2 viajes para mañana",
      cuerpo: "V-0013 Córdoba → Mendoza y V-0014 Pilar → Mendoza",
    });
  });
  it("lo cargado de noche sale a la mañana como «para hoy»", () => {
    expect(textoViajeAgregado({ viajes: [{ ...v13, cuando: "hoy" }] }).titulo).toBe("🚛 Se agregó un viaje para hoy");
    expect(textoViajeAgregado({ viajes: [{ ...v13, cuando: "manana" }] }).titulo).toBe("🚛 Se agregó un viaje para mañana");
    expect(textoViajeAgregado({ viajes: [{ ...v13, cuando: "hoy" }, { ...v13, numero: 14, cuando: "manana" }] }).titulo).toBe(
      "🚛 Se agregaron 2 viajes para hoy y mañana",
    );
  });
});

describe("textoMantenimiento", () => {
  const c = (o: object) => ({ unidad: "Mosquito 1", control: "Service", estado: "proximo", por: "km", faltan_km: 1200, faltan_dias: 90, ...o });
  it("próximo por km o por días", () => {
    expect(textoMantenimiento({ controles: [c({})] })).toEqual({ titulo: "🔧 Mantenimiento próximo", cuerpo: "Mosquito 1: Service en 1.200 km" });
    expect(textoMantenimiento({ controles: [c({ control: "RTO / VTV", por: "dias", faltan_dias: 10, faltan_km: null })] }).cuerpo).toBe("Mosquito 1: RTO / VTV vence en 10 días");
    expect(textoMantenimiento({ controles: [c({ por: "dias", faltan_dias: 1 })] }).cuerpo).toBe("Mosquito 1: Service vence mañana");
    expect(textoMantenimiento({ controles: [c({ por: "dias", faltan_dias: 0 })] }).cuerpo).toBe("Mosquito 1: Service vence hoy");
  });
  it("vencido", () => {
    expect(textoMantenimiento({ controles: [c({ estado: "vencido", por: "dias", faltan_dias: -24 })] })).toEqual({ titulo: "🔧 Mantenimiento vencido", cuerpo: "Mosquito 1: Service vencido" });
  });
  it("varios en uno", () => {
    const t = textoMantenimiento({
      controles: [c({ estado: "vencido", por: "dias" }), c({ unidad: "Camioneta", control: "Seguro", por: "dias", faltan_dias: 5 }), c({ unidad: "Mosquito 2" })],
    });
    expect(t).toEqual({ titulo: "🔧 3 avisos de mantenimiento", cuerpo: "Mosquito 1: Service vencido, Camioneta: Seguro vence en 5 días y 1 más" });
  });
});

describe("contenidoPush de los avisos nuevos", () => {
  it("cada pago o entrega tiene su propia etiqueta (uno no tapa al otro)", () => {
    const a = contenidoPush({ id: "n1", tipo: "pago_recibido", datos: { pagos: [{ cliente: "A" }] }, url: "/cobros" });
    const b = contenidoPush({ id: "n2", tipo: "pago_recibido", datos: { pagos: [{ cliente: "B" }] }, url: "/cobros" });
    expect(a?.tag).not.toBe(b?.tag);
    expect(contenidoPush({ id: "n3", tipo: "auto_entregado", datos: { entregas: [{ viaje: 1, autos: [{ dominio: "X" }] }] }, url: "/viajes" })?.titulo).toContain("V-0001");
    expect(contenidoPush({ id: "n4", tipo: "mantenimiento", datos: { controles: [{ unidad: "U", control: "C", estado: "vencido", por: "dias" }] }, url: "/mantenimiento" })?.tag).toBe("mantenimiento");
    expect(contenidoPush({ id: "n5", tipo: "viaje_agregado", datos: { viajes: [{ numero: 1, origen: "A", destino: "B", autos: 1 }] }, url: "/viajes/x" })?.titulo).toContain("Se agregó");
  });

  it("cada prueba tiene su propia etiqueta: una no reemplaza en silencio a la anterior", () => {
    const a = contenidoPush({ id: "p1", tipo: "prueba", datos: null, url: "/mas/notificaciones" });
    const b = contenidoPush({ id: "p2", tipo: "prueba", datos: null, url: "/mas/notificaciones" });
    expect(a?.tag).toBe("prueba-p1");
    expect(a?.tag).not.toBe(b?.tag);
  });
  it("sin pagos o entregas vigentes no se manda", () => {
    expect(contenidoPush({ id: "n", tipo: "pago_recibido", datos: { pagos: [] }, url: "/cobros" })).toBeNull();
    expect(contenidoPush({ id: "n", tipo: "auto_entregado", datos: { entregas: [] }, url: "/viajes" })).toBeNull();
  });
});

describe("ejemplos de los avisos nuevos", () => {
  it("el pago respeta «No mostrar montos»", () => {
    expect(ejemplos(true).pago.cuerpo).not.toContain("$");
    expect(ejemplos(false).pago.cuerpo).toContain("$");
    expect(ejemplos(false).entrega.titulo).toContain("entregado");
    expect(ejemplos(false).mantenimiento.titulo).toContain("Mantenimiento");
  });
});

describe("pedidos de lugar (próximas salidas)", () => {
  it("uno: cliente, autos, ciudad y día", () => {
    expect(textoPedidosLugar({ pedidos: [{ cliente: "Concesionaria Norte", lugares: 2, destino: "Córdoba", salida: "2027-01-14" }] })).toEqual({
      titulo: "🙋 Pedido de lugar",
      cuerpo: "Concesionaria Norte · 2 autos · Córdoba, jue 14/01",
    });
    expect(textoPedidosLugar({ pedidos: [{ cliente: "Juan Pérez", lugares: 1, destino: null, salida: "2027-01-16" }] }).cuerpo).toBe("Juan Pérez · 1 auto · sáb 16/01");
  });
  it("varios: uno solo con la lista", () => {
    const t = textoPedidosLugar({
      pedidos: [
        { cliente: "Concesionaria Norte", lugares: 2, destino: "Córdoba", salida: "2027-01-14" },
        { cliente: "Juan Pérez", lugares: 1, destino: "Rosario", salida: "2027-01-15" },
        { cliente: "Rally Team", lugares: 1, destino: "Salta", salida: "2027-01-16" },
      ],
    });
    expect(t).toEqual({ titulo: "🙋 3 pedidos de lugar", cuerpo: "Concesionaria Norte, Juan Pérez y 1 más" });
  });
  it("cada aviso tiene su etiqueta, lleva al pedido y nunca plata ni campos de más", () => {
    const a = contenidoPush({ id: "n1", tipo: "pedido_lugar", datos: { pedidos: [{ cliente: "A", lugares: 1, destino: "Córdoba", salida: "2027-01-14" }] }, url: "/pedidos/x" });
    expect(a).toMatchObject({ tag: "pedido_lugar-n1", url: "/pedidos/x" });
    expect(`${a?.titulo} ${a?.cuerpo}`).not.toMatch(/\$|USD/);
    expect(contenidoPush({ id: "n2", tipo: "pedido_lugar", datos: { pedidos: [] }, url: "/pedidos" })).toBeNull();
    expect(contenidoPush({ id: "n3", tipo: "pedido_lugar", datos: { pedidos: [{ cliente: "A", lugares: 0, salida: "2027-01-14" }] }, url: "/pedidos" })).toBeNull();
  });
  it("viene apagado por defecto (el dueño lo prende en la página) y tiene ejemplo", () => {
    expect(PREFERENCIAS_POR_DEFECTO.pedidos).toBe(false);
    expect(ejemplos(true).pedido.titulo).toBe("🙋 Pedido de lugar");
  });
});

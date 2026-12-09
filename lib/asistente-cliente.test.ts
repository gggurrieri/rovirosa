import { describe, expect, it } from "vitest";
import { interpretarPedidoCliente } from "./asistente-cliente";
import { normalizar, responder } from "./asistente-prototipo";

const params = (href: string) => Object.fromEntries(new URL(href, "https://x").searchParams);

describe("asistente: crear un cliente", () => {
  it("el pedido de la captura arma el cliente y el link para revisar", () => {
    const r = responder("Crea un nuevo cliente que se llame Tiberio con numero de celular 1164552139");
    expect(r.clave).toBe("clienteNuevo");
    expect(r.datos).toEqual([
      { etiqueta: "Nombre", valor: "Tiberio" },
      { etiqueta: "WhatsApp", valor: "11 6455-2139" },
    ]);
    expect(r.enlace?.texto).toBe("Revisar y guardar");
    expect(r.enlace?.href.startsWith("/clientes/nuevo?")).toBe(true);
    expect(params(r.enlace!.href)).toEqual({ nombre: "Tiberio", whatsapp: "11 6455-2139", desde: "asistente" });
  });

  it.each([
    ["Creá un cliente Tiberio con celular 11 6455-2139", "Tiberio"],
    ["agregá el cliente Juan Carlos Gómez, whatsapp 11-6455-2139", "Juan Carlos Gómez"],
    ["cargame un cliente nuevo: tiberio rossi y su número es 1164552139", "Tiberio Rossi"],
    ["Nuevo cliente Autos del Sur S.A. tel 0351 15 555-1234", "Autos del Sur S.A."],
    ["Agregá a Tiberio como cliente con celular 1164552139", "Tiberio"],
    ["crear cliente de nombre María José Ñúñez cel +54 9 11 6455 2139", "María José Ñúñez"],
  ])("%s → %s", (pregunta, nombre) => {
    const r = responder(pregunta);
    expect(r.clave).toBe("clienteNuevo");
    expect(r.datos?.[0].valor).toBe(nombre);
  });

  it("sin número: pregunta el WhatsApp y ofrece cargarlo sin WhatsApp", () => {
    const r = responder("Creá un cliente que se llame Tiberio");
    expect(r.clave).toBe("clienteWhatsApp");
    expect(r.resumen[0]).toBe("¿Cuál es el WhatsApp de Tiberio?");
    expect(params(r.enlace!.href)).toEqual({ nombre: "Tiberio", desde: "asistente" });
  });

  it("número con 15 o sin característica: pide el número completo", () => {
    for (const p of ["Creá un cliente Tiberio con celular 15 6455-2139", "Creá un cliente Tiberio con celular 6455-2139"]) {
      const r = responder(p);
      expect(r.clave).toBe("clienteWhatsApp");
      expect(r.resumen.join(" ")).toContain("Falta la característica");
    }
  });

  it("sin nombre: lo pide", () => {
    expect(responder("Creá un cliente").clave).toBe("clienteNombre");
    expect(responder("Agregá un cliente nuevo con celular 1164552139").clave).toBe("clienteNombre");
  });

  it("nunca guarda: no hay botón de confirmar ni orden", () => {
    const r = responder("Creá un cliente Tiberio con celular 1164552139");
    expect(r.orden).toBeUndefined();
    expect(r.accion).toBeUndefined();
  });

  it("las preguntas sobre clientes siguen yendo a su respuesta", () => {
    expect(responder("¿Quién me debe más?").clave).toBe("deuda");
    expect(responder("¿Cuántos clientes nuevos tuve?").clave).not.toMatch(/^cliente/);
    expect(responder("¿Este cliente me debe algo?").clave).toBe("clienteDeuda");
  });

  it("interpretar: el nombre termina en el número aunque no diga «con»", () => {
    expect(interpretarPedidoCliente("Creá cliente Tiberio 1164552139")).toMatchObject({ nombre: "Tiberio", numeroEscrito: "1164552139" });
    expect(normalizar("Creá")).toBe("crea");
  });
});

it("el punto final se saca, salvo en una sigla", () => {
  expect(interpretarPedidoCliente("Creá un cliente Tiberio.").nombre).toBe("Tiberio");
});

import { describe, expect, it } from "vitest";
import { pedidoVencido, rutaHacia, sumarPedido, unidadPorNombre, urlCompletar, type Pedido } from "./asistente-pedidos";
import { responder } from "./asistente-prototipo";

const salta: Pedido = { id: "Amarok-2026-12-14", unidad: "Amarok", destino: "Salta", sale: "2026-12-14", vuelve: "2026-12-17" };

describe("pedidos del asistente", () => {
  it("el más nuevo va primero", () => {
    const mendoza = { ...salta, id: "Amarok-2026-12-21", destino: "Mendoza", sale: "2026-12-21", vuelve: "2026-12-23" };
    expect(sumarPedido([salta], mendoza).map((p) => p.destino)).toEqual(["Mendoza", "Salta"]);
  });

  it("la misma unidad el mismo día no se duplica: queda el último pedido", () => {
    const otra = { ...salta, destino: "Jujuy" };
    const lista = sumarPedido(sumarPedido([], salta), otra);
    expect(lista).toHaveLength(1);
    expect(lista[0].destino).toBe("Jujuy");
  });

  it("otra unidad el mismo día sí suma", () => {
    expect(sumarPedido([salta], { ...salta, id: "x", unidad: "Mosquito 2" })).toHaveLength(2);
  });

  it("vencido solo si la salida ya pasó", () => {
    expect(pedidoVencido(salta, "2026-12-14")).toBe(false);
    expect(pedidoVencido(salta, "2026-12-15")).toBe(true);
  });

  it("completar abre Nuevo viaje con todo cargado", () => {
    const url = new URL(urlCompletar(salta), "https://x");
    expect(url.pathname).toBe("/viajes/nuevo");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      pedido: salta.id,
      unidadNombre: "Amarok",
      destino: "Salta",
      fecha: "2026-12-14",
      llegada: "2026-12-17",
    });
  });

  it("la reserva confirmada trae el pedido con fechas reales", () => {
    const r = responder("Agendá un viaje a Salta el lunes 14/12 con la Amarok", "2026-12-09");
    expect(r.orden?.pedido).toEqual({ unidad: "Amarok", destino: "Salta", sale: "2026-12-14", vuelve: "2026-12-17" });
  });
});

describe("unidad por nombre", () => {
  const unidades = [
    { id: "1", nombre: "Mosquito 1" },
    { id: "2", nombre: "Mosquito 2" },
    { id: "3", nombre: "Camioneta" },
  ];
  it("Amarok es la camioneta", () => expect(unidadPorNombre(unidades, "Amarok")?.id).toBe("3"));
  it("por nombre exacto", () => expect(unidadPorNombre(unidades, "Mosquito 2")?.id).toBe("2"));
  it("Mosquito 1 aunque la empresa lo llame Camión 1", () =>
    expect(unidadPorNombre([{ id: "9", nombre: "Camión 1" }], "Mosquito 1")?.id).toBe("9"));
  it("si no hay ninguna parecida, nada", () => expect(unidadPorNombre(unidades, "Furgón")).toBeNull());
});

describe("ruta hacia un destino", () => {
  const tarifas = [
    { id: "a", destino: "Córdoba" },
    { id: "b", destino: "Salta" },
  ];
  it("sin importar tildes ni mayúsculas", () => expect(rutaHacia(tarifas, "cordoba")?.id).toBe("a"));
  it("sin tarifa, nada (se usa Otra ruta)", () => expect(rutaHacia(tarifas, "Bariloche")).toBeNull());
});

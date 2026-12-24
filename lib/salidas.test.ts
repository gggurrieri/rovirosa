import { describe, expect, it } from "vitest";
import {
  bajadaSalidas,
  chipEstadoOficina,
  chipLugares,
  ciudadValida,
  NO_CARGAR_EN_RETIRO,
  puedeCargarAutos,
  textoYaResuelto,
  textoElClienteVe,
  diaCorto,
  diaLargo,
  diaTitulo,
  entra,
  errorPedido,
  filtroPedidos,
  linkCargarAutos,
  mensajeAprobado,
  mensajeExitoPedido,
  mensajeRechazo,
  motivoRechazo,
  opcionesCantidad,
  type PedidoPublico,
  recorridoSalida,
  resumenLugares,
  tarjetaPedido,
  textoAprobado,
  textoMasDeCuatro,
  textoMotivoNoPublicada,
  textoNoEntra,
  textoPidio,
  textoRetiroEntrega,
  textoSalidaOficina,
  textoSiApruebas,
  fechaPedido,
  cambioLaFecha,
  mensajeCambioFecha,
  mensajeSalidaCancelada,
  type PedidoOficina,
  pedidosAbiertos,
  localidadSalida,
  pedidosQueSeCancelan,
  textoSinAviso,
} from "./salidas";

const HOY = "2027-01-10";

describe("días", () => {
  it("arma el día largo, el título y el corto", () => {
    expect(diaLargo("2027-01-14", HOY)).toBe("jueves 14/01");
    expect(diaTitulo("2027-01-16", HOY)).toBe("Sábado 16/01");
    expect(diaCorto("2027-01-13", HOY)).toBe("mié 13/01");
    expect(diaCorto("2027-01-17", HOY)).toBe("dom 17/01");
  });
  it("con otro año, lo dice", () => {
    expect(diaLargo("2026-12-31", HOY)).toBe("jueves 31/12/2026");
  });
});

describe("chip de lugares", () => {
  it("con 3 o más no dice el número", () => {
    expect(chipLugares(3)).toEqual({ texto: "Hay lugar", tono: "exito" });
    expect(chipLugares(9)).toEqual({ texto: "Hay lugar", tono: "exito" });
  });
  it("con 2 o 1 dice cuántos", () => {
    expect(chipLugares(2)).toEqual({ texto: "Lugar para 2 autos", tono: "advertencia" });
    expect(chipLugares(1)).toEqual({ texto: "Lugar para 1 auto", tono: "advertencia" });
  });
  it("las opciones de cantidad no pasan de los libres que se ven (ni de 4)", () => {
    expect(opcionesCantidad(1)).toEqual([1]);
    expect(opcionesCantidad(2)).toEqual([1, 2]);
    expect(opcionesCantidad(3)).toEqual([1, 2, 3, 4]);
    expect(textoMasDeCuatro(3, "Rovirosa")).toBe("¿Más de 4? Escribile a Rovirosa.");
    expect(textoMasDeCuatro(2, "Rovirosa")).toBeNull();
  });
});

describe("textos del cliente", () => {
  it("recorrido con y sin origen", () => {
    expect(recorridoSalida("Buenos Aires", "Córdoba")).toBe("Buenos Aires → Córdoba");
    expect(recorridoSalida(null, "Córdoba")).toBe("Hacia Córdoba");
  });
  it("bajada y éxito", () => {
    expect(bajadaSalidas(14, "Rovirosa")).toBe("Salidas con lugar en los próximos 14 días. Pedí lugar y Rovirosa te confirma.");
    expect(mensajeExitoPedido({ lugares: 2, salida: "2027-01-14", destino: "Córdoba" }, "Rovirosa", HOY)).toBe(
      "Listo, pediste lugar para 2 autos el jueves 14/01 hacia Córdoba. Cuando Rovirosa lo confirme, lo vas a ver acá.",
    );
  });
  it("un error por cada motivo de la base", () => {
    expect(errorPedido("no_entran", "Rovirosa", 3)).toBe("En esta salida ya no entran 3 autos. Elegí menos o mirá otra fecha.");
    expect(errorPedido("no_disponible", "Rovirosa", 1)).toBe("Esta salida ya no tiene lugar. Mirá las otras fechas o escribile a Rovirosa.");
    expect(errorPedido("ya_pediste", "Rovirosa", 1)).toBe("Ya pediste lugar en esta salida. Rovirosa te va a confirmar.");
    expect(errorPedido("pendientes", "Rovirosa", 1)).toBe("Tenés 3 pedidos esperando confirmación. Esperá la respuesta o escribile a Rovirosa.");
    expect(errorPedido("espera", "Rovirosa", 1)).toBe("Esperá un minuto para pedir en otra salida.");
    expect(errorPedido("limite", "Rovirosa", 1)).toBe("Ya mandaste varios pedidos. Esperá un rato o escribile a Rovirosa.");
    expect(errorPedido("datos", "Rovirosa", 1)).toBe("Revisá cuántos autos son y escribí la ciudad de retiro: solo el nombre, sin números ni links.");
    expect(errorPedido(null, "Rovirosa", 1)).toBe("No pudimos mandar tu pedido. Probá de nuevo en un rato o escribile a Rovirosa.");
  });
});

describe("tarjetas de «Tus pedidos de lugar»", () => {
  const pedido = (x: Partial<PedidoPublico>): PedidoPublico => ({
    estado: "pendiente",
    lugares: 2,
    salida: "2027-01-14",
    salida_pedida: "2027-01-14",
    origen: "Buenos Aires",
    destino: "Córdoba",
    pedido_el: "2027-01-10",
    ...x,
  });
  it("cada estado con su chip y su texto", () => {
    expect(tarjetaPedido(pedido({}), "Rovirosa", HOY)).toEqual({
      titulo: "2 autos · jueves 14/01 · Buenos Aires → Córdoba",
      chip: { texto: "Esperando confirmación", tono: "advertencia" },
      texto: "Pediste el 10/01.",
      cambio: null,
    });
    expect(tarjetaPedido(pedido({ estado: "aprobado" }), "Rovirosa", HOY).chip.texto).toBe("Confirmado");
    expect(tarjetaPedido(pedido({ estado: "aprobado" }), "Rovirosa", HOY).texto).toBe(
      "Tenés 2 lugares. Rovirosa te va a escribir para coordinar el retiro.",
    );
    expect(tarjetaPedido(pedido({ estado: "rechazado" }), "Rovirosa", HOY).chip.texto).toBe("No hubo lugar");
    expect(tarjetaPedido(pedido({ estado: "rechazado" }), "Rovirosa", HOY).texto).toBe("Mirá otras fechas abajo o escribile a Rovirosa.");
    expect(tarjetaPedido(pedido({ estado: "salida_cancelada" }), "Rovirosa", HOY).chip.texto).toBe("Salida cancelada");
    expect(tarjetaPedido(pedido({ estado: "cancelado" }), "Rovirosa", HOY).chip.texto).toBe("Reserva cancelada");
    expect(tarjetaPedido(pedido({ estado: "salio_sin_cargar" }), "Rovirosa", HOY)).toMatchObject({
      chip: { texto: "La salida ya pasó", tono: "neutro" },
      texto: "Si todavía necesitás lugar, escribile a Rovirosa.",
      cambio: null,
    });
    expect(tarjetaPedido(pedido({ estado: "vencido" }), "Rovirosa", HOY)).toMatchObject({
      chip: { texto: "Sin respuesta", tono: "neutro" },
      texto: "La salida ya pasó. Si todavía necesitás lugar, pedí en otra fecha.",
    });
  });
  it("reprogramado: suma la línea del cambio (solo si sigue abierto)", () => {
    expect(tarjetaPedido(pedido({ salida: "2027-01-16" }), "Rovirosa", HOY).cambio).toBe("La salida cambió al sábado 16/01.");
    expect(tarjetaPedido(pedido({ salida: "2027-01-16", estado: "rechazado" }), "Rovirosa", HOY).cambio).toBeNull();
  });
  it("sin origen: «Hacia …» y 1 auto en singular", () => {
    expect(tarjetaPedido(pedido({ origen: null, lugares: 1 }), "Rovirosa", HOY).titulo).toBe("1 auto · jueves 14/01 · Hacia Córdoba");
  });
});

describe("oficina", () => {
  it("resumen de lugares", () => {
    expect(resumenLugares({ capacidad: 9, ocupados: 5, reservados: 2, libres: 2 })).toBe("5 de 9 ocupados · 2 reservados · 2 libres");
    expect(resumenLugares({ capacidad: 9, ocupados: 8, reservados: 0, libres: 1 })).toBe("8 de 9 ocupados · 1 libre");
    expect(resumenLugares({ capacidad: 3, ocupados: 2, reservados: 1, libres: 0 })).toBe("2 de 3 ocupados · 1 reservado · 0 libres");
    expect(resumenLugares({ capacidad: null, ocupados: 2, reservados: 0, libres: null })).toMatch(/^Sin unidad asignada/);
  });
  it("si aprobás / no entra", () => {
    expect(textoSiApruebas(3, 2)).toBe("Si aprobás, queda 1.");
    expect(textoSiApruebas(5, 2)).toBe("Si aprobás, quedan 3.");
    expect(textoSiApruebas(2, 2)).toBe("Si aprobás, no queda ningún lugar.");
    expect(textoNoEntra(1, 2)).toBe("No entra: queda 1 lugar y pide 2. Escribile para ofrecerle 1 u otra fecha.");
    expect(textoNoEntra(0, 2)).toBe("No entra: no queda lugar. Escribile para ofrecerle otra fecha.");
    expect(entra({ libres: 2, lugares: 2 })).toBe(true);
    expect(entra({ libres: 1, lugares: 2 })).toBe(false);
    expect(entra({ libres: null, lugares: 1 })).toBe(false);
  });
  it("chips de estado", () => {
    expect(chipEstadoOficina({ estado: "pendiente", faltan: 0 }).texto).toBe("Esperando respuesta");
    expect(chipEstadoOficina({ estado: "aprobado", faltan: 2 }).texto).toBe("Reservado · falta cargar");
    expect(chipEstadoOficina({ estado: "salio_sin_cargar", faltan: 2 }).texto).toBe("Salió sin cargar");
    expect(chipEstadoOficina({ estado: "vencido", faltan: 0 }).texto).toBe("Venció sin respuesta");
    expect(chipEstadoOficina({ estado: "salida_cancelada", faltan: 0 }).texto).toBe("Viaje cancelado");
  });
  it("salida, retiro y aprobado", () => {
    expect(
      textoSalidaOficina({ viaje_numero: 12, salida: "2027-01-14", origen: "Ruta 8 km 50, Pilar", destino: "Av. Colón 1234, Córdoba", unidad: "Mosquito 1" }, HOY),
    ).toBe("V-0012 · jueves 14/01 · Pilar → Córdoba · Mosquito 1");
    expect(textoRetiroEntrega("Pilar", "Córdoba")).toBe("Retira en Pilar · Entrega en Córdoba");
    expect(textoAprobado(2, 12, 2)).toBe("Reservaste 2 lugares en V-0012. Falta cargar 2 autos y sus precios.");
    expect(textoAprobado(2, 12, 1)).toBe("Reservaste 2 lugares en V-0012. Falta cargar 1 auto y su precio.");
    expect(textoAprobado(1, null, 1)).toBe("Reservaste 1 lugar. Falta cargar 1 auto y su precio.");
  });
  it("ya lo resolvió otra persona, cargar autos y deshacer", () => {
    expect(textoYaResuelto("Rodrigo", "2027-01-10T23:05:00Z")).toBe("Ya lo resolvió Rodrigo a las 20:05.");
    expect(textoYaResuelto(null, "2027-01-10T23:05:00Z")).toBe("Ya lo resolvió otra persona.");
    expect(puedeCargarAutos("programado") && puedeCargarAutos("reprogramado")).toBe(true);
    expect(puedeCargarAutos("en_retiro")).toBe(false);
    expect(NO_CARGAR_EN_RETIRO).toBe("El viaje ya está en retiro: no se pueden sumar autos.");
  });
  it("motivos de una salida prendida que no se muestra", () => {
    expect(textoMotivoNoPublicada("sin_unidad", null, HOY)).toBe("No se muestra: falta asignar unidad.");
    expect(textoMotivoNoPublicada("sin_lugar", null, HOY)).toBe("No se muestra: no queda lugar.");
    expect(textoMotivoNoPublicada("destino", null, HOY)).toContain("el destino no parece una ciudad");
    expect(textoMotivoNoPublicada("hoy", null, HOY)).toBe("No se muestra: sale hoy o ya salió.");
    expect(textoMotivoNoPublicada("lejos", "2027-01-24", HOY)).toBe("Se va a mostrar desde el 24/01.");
    expect(textoMotivoNoPublicada("service", null, HOY)).toBe("No se muestra: la unidad está en service ese día.");
    expect(textoMotivoNoPublicada("estado", null, HOY)).toBe("No se muestra: el viaje ya salió o está cancelado.");
    expect(textoMotivoNoPublicada("apagada", null, HOY)).toMatch(/Configuración → Funciones/);
    expect(textoMotivoNoPublicada("no_publicar", null, HOY)).toBeNull();
    expect(textoMotivoNoPublicada(null, null, HOY)).toBeNull();
  });
  it("hora del pedido en Buenos Aires", () => {
    expect(textoPidio("2027-01-11T00:14:00Z", HOY)).toBe("Pidió el 10/01 a las 21:14 desde su link");
    expect(fechaPedido("2027-01-11T00:14:00Z")).toBe("2027-01-10");
  });
  it("filtros y link de cargar autos", () => {
    expect(filtroPedidos("cargar")).toBe("cargar");
    expect(filtroPedidos("cualquiera")).toBe("pendientes");
    expect(linkCargarAutos("v1", "c1", 2)).toBe("/viajes/v1/editar?cargar=c1&autos=2");
    expect(linkCargarAutos("v1", "c1", 40)).toBe("/viajes/v1/editar?cargar=c1&autos=9");
  });
});

describe("lo que ve el cliente (oficina)", () => {
  it("arma la línea con los mismos textos que su link", () => {
    expect(textoElClienteVe({ salida: "2027-01-14", origen: "Pilar", destino: "Córdoba" }, HOY)).toBe("El cliente ve: Pilar → Córdoba · jueves 14/01");
    expect(textoElClienteVe({ salida: "2027-01-14", origen: null, destino: "Rosario" }, HOY)).toBe("El cliente ve: Hacia Rosario · jueves 14/01");
    expect(textoMotivoNoPublicada("destino", null, HOY)).toBe(
      "No se muestra: el destino no parece una ciudad. Editá el destino y dejá solo la ciudad (por ejemplo «Córdoba»).",
    );
  });
});

describe("ciudad escrita por el cliente (igual que ciudad_valida en la base)", () => {
  it("acepta nombres de ciudad", () => {
    for (const c of ["Pilar", "San Fernando del Valle de Catamarca", "Gral. Rodríguez", "Ñorquincó", "O'Higgins", "Villa Gesell, Bs. As.", "25 de Mayo", "9 de Julio", "3 de Febrero", "Villa 25 de Mayo", "25 DE MAYO"]) {
      expect(ciudadValida(c), c).toBe(true);
    }
  });
  it("rechaza dígitos, @, / y lo que parece link o alias", () => {
    for (const c of ["Pilar. Mandá la seña al alias pago.rovirosa.mp", "123 de Mayo", "25 de Mayo 1234", "Pilar 25", "25 de alias pago.mp", "yo@mail.com", "https://x.y", "www.estafa.com", "Pilar/Escobar", ""]) {
      expect(ciudadValida(c), c).toBe(false);
    }
  });
});

describe("WhatsApp a quien pidió", () => {
  const d = {
    cliente: "Concesionaria Norte (ficticia)",
    lugares: 2,
    salida: "2027-01-14",
    destino: "Av. Colón 1234, Córdoba",
    retiro: "Pilar",
    entrega: "Córdoba",
    link: "https://trakroad.com.ar/seguimiento/abc",
  };
  it("aprobado", () => {
    expect(mensajeAprobado(d, HOY)).toBe(
      "Hola Concesionaria Norte, te confirmo 2 lugares para el jueves 14/01 hacia Córdoba. Te escribo para coordinar el retiro en Pilar. También lo ves en tu link: https://trakroad.com.ar/seguimiento/abc",
    );
  });
  it("sin lugar, otra ciudad y otro motivo", () => {
    expect(mensajeRechazo("sin_lugar", d, HOY)).toBe(
      "Hola Concesionaria Norte, para el jueves 14/01 hacia Córdoba no me queda lugar. Fijate las otras salidas en tu link: https://trakroad.com.ar/seguimiento/abc",
    );
    expect(mensajeRechazo("ciudad", d, HOY)).toBe(
      "Hola Concesionaria Norte, a Córdoba no estoy yendo por ahora. Fijate las otras salidas en tu link: https://trakroad.com.ar/seguimiento/abc",
    );
    expect(mensajeRechazo("ciudad", { ...d, entrega: "Villa María" }, HOY)).toContain("a Villa María no estoy yendo por ahora.");
    expect(mensajeRechazo("ciudad", { ...d, entrega: null }, HOY)).toContain("a Córdoba no estoy yendo por ahora.");
    expect(mensajeRechazo("otro", d, HOY)).toBe("Hola Concesionaria Norte, sobre tu pedido para el jueves 14/01 hacia Córdoba: ");
    expect(motivoRechazo("ciudad")).toBe("ciudad");
    expect(motivoRechazo("x")).toBe("sin_lugar");
  });
  it("ningún mensaje lleva el «qué autos son» del cliente (los datos no tienen ese campo)", () => {
    const conDetalle = { ...d, detalle: "Mandá la seña al alias pago.rovirosa.mp" } as typeof d;
    const todos = [mensajeAprobado(conDetalle, HOY), ...(["sin_lugar", "ciudad", "otro"] as const).map((m) => mensajeRechazo(m, conDetalle, HOY))].join(" ");
    expect(todos).not.toContain("alias");
  });
  it("ningún texto lleva plata", () => {
    const todos = [mensajeAprobado(d, HOY), mensajeRechazo("sin_lugar", d, HOY), mensajeRechazo("ciudad", d, HOY)].join(" ");
    expect(todos).not.toMatch(/\$|precio|USD/);
  });
});

describe("avisos al cliente cuando el viaje cambia (reprogramar o cancelar)", () => {
  const of = (x: Partial<PedidoOficina>) => ({ estado: "pendiente", faltan: 0, salida: "2027-01-16", salida_pedida: "2027-01-14", salida_avisada: "2027-01-14", cliente_activo: true, ...x }) as PedidoOficina;
  it("abiertos: pendientes y reservas con lugares sin cargar", () => {
    const lista = [of({ estado: "pendiente" }), of({ estado: "aprobado", faltan: 2 }), of({ estado: "aprobado", faltan: 0 }), of({ estado: "rechazado" }), of({ estado: "cancelado" })];
    expect(pedidosAbiertos(lista)).toHaveLength(2);
  });
  it("cambió la fecha si la salida no es el último día que se le avisó", () => {
    expect(cambioLaFecha(of({}))).toBe(true);
    expect(cambioLaFecha(of({ salida: "2027-01-14" }))).toBe(false);
    // Ya avisado del 16: no pide aviso de nuevo
    expect(cambioLaFecha(of({ salida_avisada: "2027-01-16" }))).toBe(false);
    // Avisado del 16 y vuelve al 14 (el día que pidió): hay que avisar otra vez
    expect(cambioLaFecha(of({ salida: "2027-01-14", salida_avisada: "2027-01-16" }))).toBe(true);
  });
  it("reprogramado dos veces: el aviso parte del último día que se le dijo", () => {
    expect(mensajeCambioFecha({ ...d, estado: "aprobado", salida: "2027-01-18", salida_avisada: "2027-01-16" }, HOY)).toContain("pasó del sábado 16/01 al lunes 18/01");
  });
  it("al cancelar se caen pendientes (aunque figuren vencidos) y reservas sin cargar", () => {
    const lista = [
      of({ id: "a", estado: "pendiente" }),
      of({ id: "b", estado: "vencido" }),
      of({ id: "c", estado: "aprobado", faltan: 2 }),
      of({ id: "d", estado: "salio_sin_cargar", faltan: 1 }),
      of({ id: "e", estado: "cargado", faltan: 0, cargado_en: "2027-01-10T10:00:00Z" }),
      of({ id: "f", estado: "rechazado" }),
    ];
    expect(pedidosQueSeCancelan(lista).map((p) => `${p.id}:${p.estado}`)).toEqual(["a:pendiente", "b:pendiente", "c:aprobado", "d:aprobado"]);
  });
  it("sin botón para avisar: dice por qué", () => {
    expect(textoSinAviso({ cliente_activo: true })).toBe("Sin WhatsApp cargado: lo ve en su link.");
    expect(textoSinAviso({ cliente_activo: false })).toBe("Cliente desactivado: no tiene link ni recibe avisos.");
  });
  const d = { cliente: "Concesionaria Norte (ficticia)", lugares: 2, salida: "2027-01-16", salida_pedida: "2027-01-14", destino: "Av. Colón 1234, Córdoba" };
  it("reserva: sigue en pie con la fecha nueva", () => {
    expect(mensajeCambioFecha({ ...d, estado: "aprobado" }, HOY)).toBe(
      "Hola Concesionaria Norte, te aviso que la salida hacia Córdoba pasó del jueves 14/01 al sábado 16/01. Tu reserva de 2 lugares sigue en pie. Si la nueva fecha no te sirve, avisame.",
    );
  });
  it("pedido sin responder: le pregunta si le sirve", () => {
    expect(mensajeCambioFecha({ ...d, estado: "pendiente", destino: null }, HOY)).toBe(
      "Hola Concesionaria Norte, sobre tu pedido de lugar: la salida pasó del jueves 14/01 al sábado 16/01. ¿Te sirve la nueva fecha?",
    );
  });
  it("salida cancelada: la reserva o el pedido quedan sin efecto", () => {
    expect(mensajeSalidaCancelada({ ...d, estado: "aprobado", lugares: 1 }, HOY)).toBe(
      "Hola Concesionaria Norte, te aviso que se canceló la salida del sábado 16/01 hacia Córdoba, así que tu reserva de 1 lugar queda sin efecto. Si querés, vemos otra fecha.",
    );
    expect(mensajeSalidaCancelada({ ...d, estado: "pendiente", destino: "Autódromo" }, HOY)).toContain("así que tu pedido de lugar queda sin efecto");
  });
  it("nunca nombra un lugar privado ni una dirección: usa la ciudad de entrega o no dice el destino", () => {
    for (const destino of ["Haras El Paraíso", "Autódromo Oscar Gálvez", "Av. Colón 1234", "Country Los Robles"]) {
      const m = mensajeCambioFecha({ ...d, estado: "aprobado", destino }, HOY);
      expect(m).toContain("te aviso que la salida pasó del");
    }
    expect(mensajeSalidaCancelada({ ...d, estado: "aprobado", destino: "Haras El Paraíso", entrega: "Pilar" }, HOY)).toContain("hacia Pilar,");
    expect(localidadSalida("Av. Colón 1234, Córdoba")).toBe("Córdoba");
    expect(localidadSalida("25 de Mayo")).toBe("25 de Mayo");
    expect(localidadSalida("Lote 9 de Julio")).toBeNull();
  });
});

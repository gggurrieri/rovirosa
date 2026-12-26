/**
 * Resúmenes de las herramientas del asistente: funciones puras que reducen lo que devuelve la base a
 * lo mínimo que necesita el modelo, con la plata y las fechas ya escritas en formato argentino (el
 * modelo copia los textos; no convierte, no suma). Cada resumen trae también `resumen`: las líneas que
 * se muestran solas si la redacción del modelo no pasa el verificador de números.
 *
 * Nunca se incluyen DNI, teléfonos, mails ni quién recibió un auto.
 */
import { codigoViaje, formatearFecha, formatearPlata, type Moneda } from "../formato";
import type { Montos } from "../tablero";

export type Enlace = { texto: string; href: string };
export type Resultado = {
  /** Lo que ve el modelo (JSON chico). */
  datos: Record<string, unknown>;
  /** Respuesta armada por código, por si la del modelo no sirve. */
  resumen: string[];
  enlace: Enlace;
};

const MONEDAS: Moneda[] = ["ARS", "USD"];

/** { ARS: 185000000, USD: 200000 } → ["$ 1.850.000", "US$ 2.000"]. Nunca suma monedas distintas. */
export function textosMontos(m: Montos): string[] {
  return MONEDAS.filter((k) => (m[k] ?? 0) !== 0).map((k) => formatearPlata(m[k] as number, k));
}
const unir = (m: Montos) => textosMontos(m).join(" y ") || "$ 0";
const sumar = (a: Montos, b: Montos): Montos => {
  const r: Montos = { ...a };
  for (const k of MONEDAS) if (b[k]) r[k] = (r[k] ?? 0) + (b[k] as number);
  return r;
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Para buscar un cliente por parte del nombre, sin tildes ni mayúsculas. */
export const sinTildes = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// -----------------------------------------------------------------------------
// Quién debe
// -----------------------------------------------------------------------------

export type DeudaCliente = { cliente_id: string; nombre: string; deuda: Montos; vencido: Montos; autos: number; aFavor?: Montos };

export const MAX_FILAS = 10;

export function resumirDeudas(clientes: DeudaCliente[], filtro: string | null): Resultado {
  const buscado = filtro ? sinTildes(filtro) : "";
  const elegidos = buscado ? clientes.filter((c) => sinTildes(c.nombre).includes(buscado)) : clientes;
  const total = elegidos.reduce((t, c) => sumar(t, c.deuda), {} as Montos);
  const vencido = elegidos.reduce((t, c) => sumar(t, c.vencido), {} as Montos);
  const mostrados = elegidos.slice(0, MAX_FILAS);
  const enlace: Enlace =
    elegidos.length === 1 ? { texto: `Ver a ${elegidos[0].nombre}`, href: `/clientes/${elegidos[0].cliente_id}` } : { texto: "Ver cobros", href: "/cobros" };

  let resumen: string[];
  if (elegidos.length === 0) {
    resumen = [filtro ? `No encontré deudas de un cliente que se llame «${filtro}».` : "Nadie te debe nada. 🎉"];
  } else if (elegidos.length === 1) {
    const c = elegidos[0];
    resumen = [
      `${c.nombre} te debe ${unir(c.deuda)} en ${plural(c.autos, "auto", "autos")}.`,
      ...(textosMontos(c.vencido).length ? [`Vencido: ${unir(c.vencido)}.`] : []),
      // Un pago sin aplicar no resta solo: se avisa para no reclamarle de más.
      ...(c.aFavor && textosMontos(c.aFavor).length ? [`Tiene ${unir(c.aFavor)} a favor sin aplicar.`] : []),
    ];
  } else {
    resumen = [
      `Te deben ${unir(total)} entre ${plural(elegidos.length, "cliente", "clientes")}.`,
      ...mostrados.slice(0, 3).map((c) => `${c.nombre}: ${unir(c.deuda)}${textosMontos(c.vencido).length ? " (con vencido)" : ""}`),
    ];
  }

  return {
    datos: {
      filtro: filtro ?? null,
      cantidad_clientes: elegidos.length,
      total_deuda: textosMontos(total),
      total_vencido: textosMontos(vencido),
      clientes: mostrados.map((c) => ({
        cliente: c.nombre,
        debe: textosMontos(c.deuda),
        vencido: textosMontos(c.vencido),
        ...(c.aFavor && textosMontos(c.aFavor).length ? { a_favor_sin_aplicar: textosMontos(c.aFavor) } : {}),
        autos: c.autos,
      })),
      ...(elegidos.length > mostrados.length ? { otros_clientes_sin_mostrar: elegidos.length - mostrados.length } : {}),
    },
    resumen,
    enlace,
  };
}

/** Solo los que tienen algo vencido, con los días desde la entrega más vieja que se debe. */
export function resumirVencidos(clientes: DeudaCliente[], diasPorCliente: Map<string, number>): Resultado {
  const conVencido = clientes.filter((c) => textosMontos(c.vencido).length > 0);
  const total = conVencido.reduce((t, c) => sumar(t, c.vencido), {} as Montos);
  const mostrados = conVencido.slice(0, MAX_FILAS);
  return {
    datos: {
      cantidad_clientes: conVencido.length,
      total_vencido: textosMontos(total),
      clientes: mostrados.map((c) => ({
        cliente: c.nombre,
        vencido: textosMontos(c.vencido),
        ...(diasPorCliente.has(c.cliente_id) ? { dias_desde_la_entrega_mas_vieja: diasPorCliente.get(c.cliente_id) } : {}),
      })),
    },
    resumen:
      conVencido.length === 0
        ? ["No tenés cobros vencidos. 🎉"]
        : [
            `Tenés ${unir(total)} vencido entre ${plural(conVencido.length, "cliente", "clientes")}.`,
            ...mostrados.slice(0, 3).map((c) => `${c.nombre}: ${unir(c.vencido)}`),
          ],
    enlace: { texto: "Ver vencidos", href: "/cobros" },
  };
}

// -----------------------------------------------------------------------------
// Cobros recibidos
// -----------------------------------------------------------------------------

export type PagoCorto = { fecha: string; cliente_nombre: string; monto_centavos: number; moneda: Moneda };

export function resumirCobros(pagos: PagoCorto[], cantidad: number, total: Montos, rango: { desde: string; hasta: string; texto: string }): Resultado {
  const href = `/cobros/pagos?${new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })}`;
  return {
    datos: {
      periodo: rango.texto,
      cantidad_pagos: cantidad,
      total_cobrado: textosMontos(total),
      pagos: pagos.slice(0, 15).map((p) => ({ fecha: formatearFecha(p.fecha), cliente: p.cliente_nombre, monto: formatearPlata(p.monto_centavos, p.moneda) })),
    },
    resumen:
      cantidad === 0
        ? [`No registraste cobros en ${rango.texto}.`]
        : [`En ${rango.texto} cobraste ${unir(total)} en ${plural(cantidad, "pago", "pagos")}.`],
    enlace: { texto: "Ver los pagos", href },
  };
}

// -----------------------------------------------------------------------------
// Próximos viajes
// -----------------------------------------------------------------------------

export type ViajeAgenda = {
  id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: string;
  autos: number;
  unidad: string | null;
  chofer: string | null;
};

const ESTADO: Record<string, string> = {
  programado: "programado",
  reprogramado: "reprogramado",
  en_retiro: "retirando autos",
  en_viaje: "en viaje",
  entregado: "entregado",
  cerrado: "cerrado",
  cancelado: "cancelado",
};

export function resumirViajes(viajes: ViajeAgenda[], rango: { desde: string; texto: string }): Resultado {
  const vigentes = viajes.filter((v) => v.estado !== "cancelado").sort((a, b) => a.fecha_salida.localeCompare(b.fecha_salida) || a.numero - b.numero);
  const mostrados = vigentes.slice(0, 20);
  return {
    datos: {
      periodo: rango.texto,
      cantidad_viajes: vigentes.length,
      viajes: mostrados.map((v) => ({
        codigo: codigoViaje(v.numero),
        salida: formatearFecha(v.fecha_salida),
        origen: v.origen,
        destino: v.destino,
        unidad: v.unidad ?? "sin unidad",
        chofer: v.chofer ?? "sin chofer",
        autos: v.autos,
        estado: ESTADO[v.estado] ?? v.estado,
      })),
    },
    resumen:
      vigentes.length === 0
        ? [`No tenés viajes en ${rango.texto}.`]
        : [
            `Tenés ${plural(vigentes.length, "viaje", "viajes")} en ${rango.texto}.`,
            ...mostrados.slice(0, 3).map((v) => `${codigoViaje(v.numero)} · ${formatearFecha(v.fecha_salida)} · ${v.origen} → ${v.destino} · ${v.unidad ?? "sin unidad"}`),
          ],
    enlace: { texto: "Ver calendario", href: `/calendario?${new URLSearchParams({ desde: rango.desde })}` },
  };
}

// -----------------------------------------------------------------------------
// Lugares libres
// -----------------------------------------------------------------------------

export type SalidaLugares = { viaje_id: string; numero: number | null; salida: string; origen: string | null; destino: string | null; libres: number | null; capacidad: number | null };

export function resumirLugares(salidas: SalidaLugares[], pedidosPendientes: number | null): Resultado {
  const ordenadas = [...salidas].sort((a, b) => a.salida.localeCompare(b.salida));
  return {
    datos: {
      cantidad_salidas: ordenadas.length,
      salidas: ordenadas.map((s) => ({
        codigo: s.numero === null ? null : codigoViaje(s.numero),
        salida: formatearFecha(s.salida),
        recorrido: `${s.origen ?? "?"} → ${s.destino ?? "?"}`,
        lugares_libres: s.libres,
        capacidad: s.capacidad,
      })),
      ...(pedidosPendientes !== null ? { pedidos_de_lugar_pendientes: pedidosPendientes } : {}),
    },
    resumen:
      ordenadas.length === 0
        ? ["No hay salidas publicadas con lugares para ofrecer."]
        : [
            `Tenés ${plural(ordenadas.length, "salida publicada", "salidas publicadas")}.`,
            ...ordenadas.slice(0, 3).map((s) => `${formatearFecha(s.salida)} · ${s.origen ?? "?"} → ${s.destino ?? "?"} · ${s.libres === null ? "sin capacidad cargada" : plural(s.libres, "lugar libre", "lugares libres")}`),
          ],
    enlace: { texto: "Ver pedidos de lugar", href: "/pedidos" },
  };
}

// -----------------------------------------------------------------------------
// Buscar un auto
// -----------------------------------------------------------------------------

export type AutoCorto = {
  marca: string;
  modelo: string;
  anio: number | null;
  dominio: string | null;
  chasis: string | null;
  cliente: string;
  viajes: { viaje_id: string; numero: number; fecha_salida: string; origen: string; destino: string; estado: string; cancelado: boolean; fecha_entrega: string | null }[];
};

export function resumirAutos(autos: AutoCorto[], texto: string, hayMas: boolean): Resultado {
  const filas = autos.slice(0, 5).map((a) => {
    const viaje = a.viajes.find((v) => !v.cancelado) ?? null;
    return { a, viaje };
  });
  const unico = filas.length === 1 && filas[0].viaje ? filas[0].viaje : null;
  const vehiculo = (a: AutoCorto) => `${a.marca} ${a.modelo}${a.anio ? ` ${a.anio}` : ""}`;
  return {
    datos: {
      buscado: texto,
      cantidad_autos: autos.length,
      ...(hayMas ? { hay_mas_resultados: true } : {}),
      autos: filas.map(({ a, viaje }) => ({
        vehiculo: vehiculo(a),
        patente: a.dominio,
        // El chasis entero no hace falta para responder: con los últimos 6 se reconoce.
        chasis_termina_en: a.chasis ? a.chasis.slice(-6) : null,
        cliente: a.cliente,
        viaje: viaje
          ? {
              codigo: codigoViaje(viaje.numero),
              salida: formatearFecha(viaje.fecha_salida),
              recorrido: `${viaje.origen} → ${viaje.destino}`,
              estado: ESTADO[viaje.estado] ?? viaje.estado,
              entregado_el: viaje.fecha_entrega ? formatearFecha(viaje.fecha_entrega) : null,
            }
          : null,
      })),
    },
    resumen:
      filas.length === 0
        ? [`No encontré ningún auto con «${texto}».`]
        : filas.slice(0, 3).map(({ a, viaje }) =>
            viaje
              ? `${vehiculo(a)} (${a.cliente}) · ${codigoViaje(viaje.numero)} · ${ESTADO[viaje.estado] ?? viaje.estado}`
              : `${vehiculo(a)} (${a.cliente}) · sin viaje vigente`,
          ),
    enlace: unico ? { texto: `Ver ${codigoViaje(unico.numero)}`, href: `/viajes/${unico.viaje_id}` } : { texto: "Ver la búsqueda", href: `/buscar?${new URLSearchParams({ q: texto })}` },
  };
}

// -----------------------------------------------------------------------------
// Resultados del mes
// -----------------------------------------------------------------------------

export function resumirResultados(r: { viajes: number; facturado: Montos; cobrado: Montos; recuperado: Montos }, mesTexto: string): Resultado {
  return {
    datos: {
      mes: mesTexto,
      viajes: r.viajes,
      facturado: textosMontos(r.facturado),
      cobrado: textosMontos(r.cobrado),
      recuperado_de_meses_anteriores: textosMontos(r.recuperado),
    },
    resumen: [`En ${mesTexto}: ${plural(r.viajes, "viaje", "viajes")}, facturaste ${unir(r.facturado)} y cobraste ${unir(r.cobrado)}.`],
    enlace: { texto: "Ver métricas", href: "/metricas" },
  };
}

// -----------------------------------------------------------------------------
// Ganancia
// -----------------------------------------------------------------------------

export type GananciaMesCorta = { viajes: number; provisorios: number; ganancia: number; margen: string; costos_fijos_sin_cotizacion: number };

export function resumirGananciaMes(g: GananciaMesCorta, mesTexto: string): Resultado {
  const provisoria = g.provisorios > 0 || g.costos_fijos_sin_cotizacion > 0;
  if (g.viajes === 0) {
    return {
      datos: { mes: mesTexto, viajes: 0, aviso: "Todavía no salió ningún viaje ese mes: no hay ganancia para mostrar." },
      resumen: [`En ${mesTexto} todavía no salió ningún viaje: no hay ganancia para mostrar.`],
      enlace: { texto: "Ver métricas", href: "/metricas" },
    };
  }
  return {
    datos: {
      mes: mesTexto,
      viajes: g.viajes,
      ganancia: formatearPlata(g.ganancia),
      margen: g.margen,
      provisoria,
      ...(g.provisorios > 0 ? { viajes_con_datos_incompletos: g.provisorios } : {}),
      ...(g.costos_fijos_sin_cotizacion > 0 ? { aviso: "Hay costos fijos en dólares sin cotización cargada: no se descontaron." } : {}),
    },
    resumen: [
      `${provisoria ? "Ganancia provisoria" : "Ganancia"} de ${mesTexto}: ${formatearPlata(g.ganancia)} (margen ${g.margen}).`,
      ...(g.provisorios > 0 ? [`${plural(g.provisorios, "viaje tiene", "viajes tienen")} datos incompletos: el número puede cambiar.`] : []),
    ],
    enlace: { texto: "Ver métricas", href: "/metricas" },
  };
}

export type GananciaViajeCorta = {
  viaje_id: string;
  numero: number;
  ingresos: number;
  gastos_total: number;
  chofer_costo: number;
  ganancia: number;
  margen: string;
  confiable: boolean;
  motivos: string | null;
};

export function resumirGananciaViaje(v: GananciaViajeCorta): Resultado {
  const codigo = codigoViaje(v.numero);
  return {
    datos: {
      viaje: codigo,
      precio_de_los_autos: formatearPlata(v.ingresos),
      gastos: formatearPlata(v.gastos_total),
      chofer: formatearPlata(v.chofer_costo),
      ganancia: formatearPlata(v.ganancia),
      margen: v.margen,
      provisoria: !v.confiable,
      ...(v.motivos ? { por_que_es_provisoria: v.motivos } : {}),
    },
    resumen: [
      `${v.confiable ? "Ganancia" : "Ganancia provisoria"} de ${codigo}: ${formatearPlata(v.ganancia)} (margen ${v.margen}).`,
      ...(v.motivos ? [v.motivos] : []),
    ],
    enlace: { texto: `Ver ${codigo}`, href: `/viajes/${v.viaje_id}` },
  };
}

// -----------------------------------------------------------------------------
// Gastos
// -----------------------------------------------------------------------------

export type GastoCorto = { tipo: string; chofer: string | null; monto_centavos: number; revision: string };

const TIPO: Record<string, string> = { combustible: "combustible", peaje: "peajes", viatico: "viáticos", otro: "otros" };

export function resumirGastos(gastos: GastoCorto[], rango: { desde: string; hasta: string; texto: string }): Resultado {
  const porTipo = new Map<string, number>();
  const porChofer = new Map<string, number>();
  let total = 0;
  for (const g of gastos) {
    total += g.monto_centavos;
    porTipo.set(g.tipo, (porTipo.get(g.tipo) ?? 0) + g.monto_centavos);
    const chofer = g.chofer ?? "Sin chofer";
    porChofer.set(chofer, (porChofer.get(chofer) ?? 0) + g.monto_centavos);
  }
  const sinRevisar = gastos.filter((g) => g.revision === "pendiente").length;
  const tipos = [...porTipo.entries()].sort((a, b) => b[1] - a[1]);
  return {
    datos: {
      periodo: rango.texto,
      cantidad_gastos: gastos.length,
      total: formatearPlata(total),
      por_tipo: tipos.map(([t, m]) => ({ tipo: TIPO[t] ?? t, total: formatearPlata(m) })),
      por_chofer: [...porChofer.entries()].sort((a, b) => b[1] - a[1]).map(([c, m]) => ({ chofer: c, total: formatearPlata(m) })),
      ...(sinRevisar > 0 ? { gastos_sin_revisar: sinRevisar } : {}),
    },
    resumen:
      gastos.length === 0
        ? [`No hay gastos cargados en ${rango.texto}.`]
        : [
            `En ${rango.texto} se gastó ${formatearPlata(total)} en ${plural(gastos.length, "gasto", "gastos")}.`,
            ...tipos.slice(0, 3).map(([t, m]) => `${TIPO[t] ?? t}: ${formatearPlata(m)}`),
          ],
    enlace: { texto: "Ver gastos", href: `/gastos?${new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })}` },
  };
}

// -----------------------------------------------------------------------------
// Choferes, unidades y clientes (sin teléfonos, WhatsApp, mails ni notas: no hacen falta para responder)
// -----------------------------------------------------------------------------

type Proximo = { numero: number; fecha_salida: string };
const proximosTexto = (p: Proximo[]) => p.slice(0, 3).map((v) => ({ codigo: codigoViaje(v.numero), salida: formatearFecha(v.fecha_salida) }));
const filtrar = <T extends { nombre: string }>(filas: T[], filtro: string | null) => {
  const buscado = filtro ? sinTildes(filtro) : "";
  return buscado ? filas.filter((f) => sinTildes(f.nombre).includes(buscado)) : filas;
};

/** Primera línea de una lista: con filtro nombra a los encontrados (para preguntar cuál); sin filtro, el total de la empresa. */
function cabecera(
  p: { activos: number; inactivos: number; filtro: string | null; nombres: string[] },
  w: { uno: string; varios: string; activo: string; activos: string; baja: string; bajas: string },
): string {
  if (p.filtro) return `Encontré ${p.activos + p.inactivos} ${w.varios} con «${p.filtro}»: ${p.nombres.slice(0, 5).join(", ")}${p.nombres.length > 5 ? " y otros" : ""}.`;
  if (p.activos === 0) return `No tenés ${w.varios} ${w.activos.split(" ").pop()} (${plural(p.inactivos, w.baja, w.bajas)}).`;
  return `Tenés ${plural(p.activos, `${w.uno} ${w.activo}`, `${w.varios} ${w.activos}`)}${p.inactivos ? ` y ${plural(p.inactivos, w.baja, w.bajas)}` : ""}.`;
}
const PALABRAS_CHOFER = { uno: "chofer", varios: "choferes", activo: "activo", activos: "activos", baja: "dado de baja", bajas: "dados de baja" };
const PALABRAS_UNIDAD = { uno: "unidad", varios: "unidades", activo: "activa", activos: "activas", baja: "dada de baja", bajas: "dadas de baja" };
const PALABRAS_CLIENTE = { uno: "cliente", varios: "clientes", activo: "activo", activos: "activos", baja: "dado de baja", bajas: "dados de baja" };

export type ChoferCorto = { id: string; nombre: string; activo: boolean; proximos: Proximo[] };

export function resumirChoferes(choferes: ChoferCorto[], filtro: string | null, enlace: Enlace): Resultado {
  const elegidos = filtrar(choferes, filtro);
  const activos = elegidos.filter((c) => c.activo);
  const inactivos = elegidos.length - activos.length;
  // De los dados de baja (ex empleados) va solo la cantidad, salvo que se pregunte por uno en particular.
  const mostrados = (filtro ? [...activos, ...elegidos.filter((c) => !c.activo)] : activos).slice(0, MAX_FILAS);
  let resumen: string[];
  if (elegidos.length === 0) resumen = [filtro ? `No encontré un chofer que se llame «${filtro}».` : "No tenés choferes cargados."];
  else if (elegidos.length === 1) {
    const c = elegidos[0];
    resumen = [
      `${c.nombre}${c.activo ? "" : " (dado de baja)"}: ${c.proximos.length === 0 ? "sin viajes por salir" : plural(c.proximos.length, "viaje por salir", "viajes por salir")}.`,
      ...c.proximos.slice(0, 3).map((v) => `${codigoViaje(v.numero)} · sale el ${formatearFecha(v.fecha_salida)}`),
    ];
  } else
    resumen = [
      cabecera({ activos: activos.length, inactivos, filtro, nombres: mostrados.map((c) => `${c.nombre}${c.activo ? "" : " (dado de baja)"}`) }, PALABRAS_CHOFER),
      ...activos.slice(0, 5).map((c) => `${c.nombre}: ${c.proximos.length === 0 ? "sin viajes por salir" : plural(c.proximos.length, "viaje por salir", "viajes por salir")}`),
    ];
  return {
    datos: {
      filtro: filtro ?? null,
      ...(filtro ? { aclaracion: "Las cantidades son solo de los que coinciden con el filtro." } : {}),
      cantidad_choferes_activos: activos.length,
      cantidad_choferes_dados_de_baja: inactivos,
      cantidad_choferes_total: elegidos.length,
      choferes: mostrados.map((c) => ({
        chofer: c.nombre,
        activo: c.activo,
        cantidad_viajes_por_salir: c.proximos.length,
        proximos_viajes: proximosTexto(c.proximos),
      })),
      ...((filtro ? elegidos.length : activos.length) > mostrados.length ? { otros_choferes_sin_mostrar: (filtro ? elegidos.length : activos.length) - mostrados.length } : {}),
    },
    resumen,
    enlace,
  };
}

export type UnidadCorta = {
  id: string;
  nombre: string;
  patente: string | null;
  tipo: "mosquito" | "camioneta_carro" | "otro";
  capacidad_autos: number;
  chofer: string | null;
  activa: boolean;
  proximos: Proximo[];
};
export type AvisoCorto = {
  unidad_id: string;
  control: string;
  estado: { estado: "vencido" | "proximo" | "ok" | "sin_datos"; proximaFecha: string | null; faltanKm: number | null };
};

const TIPO_UNIDAD: Record<UnidadCorta["tipo"], string> = { mosquito: "camión mosquito", camioneta_carro: "camioneta con carro", otro: "otro tipo" };
const km = (n: number) => `${new Intl.NumberFormat("es-AR").format(Math.abs(n))} km`;

/** `avisos`: null si la empresa no tiene Mantenimiento prendido (no se menciona). */
export function resumirUnidades(unidades: UnidadCorta[], avisos: AvisoCorto[] | null, filtro: string | null, enlace: Enlace): Resultado {
  const elegidas = filtrar(unidades, filtro);
  const activas = elegidas.filter((u) => u.activa);
  const inactivas = elegidas.length - activas.length;
  const mostradas = [...activas, ...elegidas.filter((u) => !u.activa)].slice(0, MAX_FILAS);
  const avisosDe = (id: string) =>
    (avisos ?? [])
      .filter((a) => a.unidad_id === id && (a.estado.estado === "vencido" || a.estado.estado === "proximo"))
      .map((a) => ({
        control: a.control,
        estado: a.estado.estado === "vencido" ? "vencido" : "por vencer",
        ...(a.estado.proximaFecha ? { fecha: formatearFecha(a.estado.proximaFecha) } : {}),
        ...(a.estado.faltanKm !== null ? { [a.estado.faltanKm < 0 ? "pasado_por" : "faltan"]: km(a.estado.faltanKm) } : {}),
      }));
  const vencidos = activas.flatMap((u) => avisosDe(u.id).filter((a) => a.estado === "vencido").map((a) => `${u.nombre}: ${a.control} vencido`));
  let resumen: string[];
  if (elegidas.length === 0) resumen = [filtro ? `No encontré una unidad que se llame «${filtro}».` : "No tenés unidades cargadas."];
  else if (elegidas.length === 1) {
    const u = elegidas[0];
    resumen = [
      `${u.nombre}: ${TIPO_UNIDAD[u.tipo]}, lleva ${plural(u.capacidad_autos, "auto", "autos")}${u.chofer ? `, chofer habitual ${u.chofer}` : ""}${u.activa ? "" : " (dada de baja)"}.`,
      ...u.proximos.slice(0, 3).map((v) => `${codigoViaje(v.numero)} · sale el ${formatearFecha(v.fecha_salida)}`),
      ...avisosDe(u.id)
        .slice(0, 3)
        .map((a) => `${a.control}: ${a.estado}${"fecha" in a ? ` (${a.fecha})` : ""}${"pasado_por" in a ? ` (pasado por ${a.pasado_por})` : ""}${"faltan" in a ? ` (faltan ${a.faltan})` : ""}`),
    ];
  } else
    resumen = [
      cabecera({ activos: activas.length, inactivos: inactivas, filtro, nombres: mostradas.map((u) => `${u.nombre}${u.activa ? "" : " (dada de baja)"}`) }, PALABRAS_UNIDAD),
      ...activas.slice(0, 5).map((u) => `${u.nombre}: ${TIPO_UNIDAD[u.tipo]}, ${plural(u.capacidad_autos, "auto", "autos")}`),
      ...vencidos.slice(0, 3),
    ];
  return {
    datos: {
      filtro: filtro ?? null,
      ...(filtro ? { aclaracion: "Las cantidades son solo de las que coinciden con el filtro." } : {}),
      cantidad_unidades_activas: activas.length,
      cantidad_unidades_dadas_de_baja: inactivas,
      cantidad_unidades_total: elegidas.length,
      cantidad_autos_entre_las_activas: activas.reduce((t, u) => t + u.capacidad_autos, 0),
      unidades: mostradas.map((u) => ({
        unidad: u.nombre,
        tipo: TIPO_UNIDAD[u.tipo],
        capacidad_autos: u.capacidad_autos,
        chofer_habitual: u.chofer,
        activa: u.activa,
        cantidad_viajes_por_salir: u.proximos.length,
        proximos_viajes: proximosTexto(u.proximos),
        ...(avisos ? { mantenimiento_vencido_o_por_vencer: avisosDe(u.id) } : {}),
      })),
      ...(avisos === null ? { aviso: "La empresa no lleva el mantenimiento en TrakRoad." } : {}),
      ...(elegidas.length > mostradas.length ? { otras_unidades_sin_mostrar: elegidas.length - mostradas.length } : {}),
    },
    resumen,
    enlace,
  };
}

export type ClienteCorto = {
  id: string;
  nombre: string;
  tipo: "concesionaria" | "particular" | "coleccionista" | "otro";
  ciudad: string | null;
  activo: boolean;
  saldo: Montos;
  vencido: Montos;
  aFavor: Montos;
  viajes: number;
  ultimoViaje: string | null;
};
const TIPO_CLIENTE: Record<ClienteCorto["tipo"], string> = { concesionaria: "concesionaria", particular: "particular", coleccionista: "coleccionista", otro: "otro" };

export function resumirClientes(clientes: ClienteCorto[], filtro: string | null): Resultado {
  const elegidos = filtrar(clientes, filtro);
  const activos = elegidos.filter((c) => c.activo);
  const inactivos = elegidos.length - activos.length;
  // Sin filtro, primero los que más viajan.
  const orden = [...activos, ...elegidos.filter((c) => !c.activo)];
  if (!filtro) orden.sort((a, b) => Number(b.activo) - Number(a.activo) || b.viajes - a.viajes || a.nombre.localeCompare(b.nombre));
  const mostrados = orden.slice(0, MAX_FILAS);
  const porTipo: Record<string, number> = {};
  for (const c of activos) porTipo[TIPO_CLIENTE[c.tipo]] = (porTipo[TIPO_CLIENTE[c.tipo]] ?? 0) + 1;

  let resumen: string[];
  if (elegidos.length === 0) resumen = [filtro ? `No encontré un cliente que se llame «${filtro}».` : "No tenés clientes cargados."];
  else if (elegidos.length === 1) {
    const c = elegidos[0];
    resumen = [
      // La deuda va en la primera línea: es la que el código pone siempre arriba de la respuesta del modelo.
      `${c.nombre}${c.activo ? "" : " (dado de baja)"}: ${plural(c.viajes, "viaje", "viajes")}${c.ultimoViaje ? `, última salida el ${formatearFecha(c.ultimoViaje)}` : ""}. ${textosMontos(c.saldo).length ? `Te debe ${unir(c.saldo)}${textosMontos(c.vencido).length ? ` (vencido: ${unir(c.vencido)})` : ""}.` : "No te debe nada."}`,
      ...(textosMontos(c.aFavor).length ? [`Tiene ${unir(c.aFavor)} a favor sin aplicar.`] : []),
    ];
  } else
    resumen = [
      cabecera({ activos: activos.length, inactivos, filtro, nombres: mostrados.map((c) => `${c.nombre}${c.activo ? "" : " (dado de baja)"}`) }, PALABRAS_CLIENTE),
      ...mostrados.slice(0, 3).map((c) => `${c.nombre}: ${plural(c.viajes, "viaje", "viajes")}`),
    ];
  return {
    datos: {
      filtro: filtro ?? null,
      ...(filtro ? { aclaracion: "Las cantidades son solo de los que coinciden con el filtro." } : {}),
      cantidad_clientes_activos: activos.length,
      cantidad_clientes_dados_de_baja: inactivos,
      cantidad_clientes_total: elegidos.length,
      clientes_activos_por_tipo: porTipo,
      clientes: mostrados.map((c) => ({
        cliente: c.nombre,
        tipo: TIPO_CLIENTE[c.tipo],
        activo: c.activo,
        // Cuenta también los programados: la última salida puede ser futura.
        cantidad_viajes_incluidos_programados: c.viajes,
        ultima_salida: c.ultimoViaje ? formatearFecha(c.ultimoViaje) : null,
        debe: textosMontos(c.saldo),
        vencido: textosMontos(c.vencido),
        ...(textosMontos(c.aFavor).length ? { a_favor_sin_aplicar: textosMontos(c.aFavor) } : {}),
      })),
      ...(elegidos.length > mostrados.length ? { otros_clientes_sin_mostrar: elegidos.length - mostrados.length } : {}),
    },
    resumen,
    enlace: elegidos.length === 1 ? { texto: `Ver a ${elegidos[0].nombre}`, href: `/clientes/${elegidos[0].id}` } : { texto: "Ver clientes", href: "/clientes" },
  };
}

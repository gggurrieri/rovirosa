/**
 * Herramientas de solo lectura del asistente. Cada una reutiliza la misma consulta que usa la pantalla
 * (lib/datos-*.ts), que corre con la sesión de quien pregunta: RLS filtra la empresa y el rol. Ninguna
 * recibe una empresa ni un usuario como parámetro, y ninguna escribe nada.
 *
 * La lista que se le manda al modelo se arma según el rol y lo que la empresa tiene prendido
 * (herramientasPara); cada herramienta igual vuelve a controlar su permiso al correr.
 */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { costosDelMes } from "../costos-fijos";
import { obtenerClientesResumen } from "../datos-clientes";
import { obtenerCobranza } from "../datos-cobranza";
import { obtenerChoferesConfig, obtenerUnidadesConfig } from "../datos-configuracion";
import { buscarPagos, obtenerSaldosClientes } from "../datos-cobros";
import { buscarAutos } from "../datos-buscar";
import { obtenerAgenda } from "../datos-calendario";
import { leerCostosFijos } from "../datos-costos-fijos";
import { ajustesGanancia, gananciaDeViajes, mantenimientosDelPeriodo } from "../datos-ganancia";
import { leerGastos } from "../datos-gastos";
import { obtenerResultados } from "../datos-hoy";
import { avisosDeMantenimiento } from "../datos-mantenimiento";
import { lugaresDeViaje, pedidosDeLugar, salidasVistaCliente } from "../datos-pedidos";
import { buscarViajesPorCodigo } from "../datos-buscar";
import { hoyEnArgentina, sumarDias } from "../formato";
import type { Funcion } from "../funciones";
import { formatearMargen, gananciaPorMes, textoMotivos } from "../ganancia";
import { nombreMes } from "../metricas";
import { PERIODOS, type Periodo, rangoDe } from "./periodos";
import { armarPropuesta, candidatosPorLugar, ESTADOS_PEDIDOS, type ViajeCandidato } from "./propuestas";
import {
  type Resultado,
  resumirAutos,
  resumirChoferes,
  resumirClientes,
  resumirCobros,
  resumirDeudas,
  resumirGananciaMes,
  resumirGananciaViaje,
  resumirGastos,
  resumirLugares,
  resumirResultados,
  resumirUnidades,
  resumirVencidos,
  resumirViajes,
} from "./resumenes";

/** Quién pregunta: lo decide el servidor, nunca el modelo ni el navegador. */
export type Contexto = {
  rol: "dueno" | "administrativo";
  veGanancia: boolean;
  funciones: ReadonlySet<Funcion>;
  ahora: Date;
};

type Definicion<E extends z.ZodType> = {
  nombre: string;
  descripcion: string;
  propiedades: Record<string, unknown>;
  requeridas: string[];
  entrada: E;
  puede: (c: Contexto) => boolean;
  correr: (entrada: z.infer<E>, c: Contexto) => Promise<Resultado>;
};

const periodo = (descripcion: string, opciones: readonly Periodo[] = PERIODOS) => ({ type: "string", enum: [...opciones], description: descripcion });
const MESES: readonly Periodo[] = ["este_mes", "mes_pasado"];

const definir = <E extends z.ZodType>(d: Definicion<E>) => d;

const HERRAMIENTAS = [
  definir({
    nombre: "deudas_clientes",
    descripcion:
      "Quién le debe plata a la empresa y cuánto, por cliente (autos sin cobrar, incluido lo vencido). Opcional: parte del nombre de un cliente para ver solo ese.",
    propiedades: { cliente: { type: "string", description: "Parte del nombre del cliente, por ejemplo «Pérez». Vacío para todos." } },
    requeridas: [],
    entrada: z.strictObject({ cliente: z.string().trim().max(60).optional() }),
    puede: () => true,
    async correr({ cliente }) {
      return resumirDeudas(await obtenerSaldosClientes(), cliente ? cliente : null);
    },
  }),
  definir({
    nombre: "cobros_vencidos",
    descripcion: "Los clientes con cobros vencidos (autos entregados hace más de los días de plazo sin cobrar todo), con cuánto y hace cuántos días.",
    propiedades: {},
    requeridas: [],
    entrada: z.strictObject({}),
    puede: () => true,
    async correr() {
      const [saldos, cobranza] = await Promise.all([obtenerSaldosClientes(), obtenerCobranza()]);
      return resumirVencidos(saldos, new Map(cobranza.map((c) => [c.cliente_id, c.dias])));
    },
  }),
  definir({
    nombre: "cobros_recibidos",
    descripcion: "Los pagos que se registraron en un período: quién pagó, cuándo y cuánto, con el total.",
    propiedades: { periodo: periodo("Período de los pagos") },
    requeridas: ["periodo"],
    entrada: z.strictObject({ periodo: z.enum(PERIODOS) }),
    puede: () => true,
    async correr({ periodo: p }, c) {
      const rango = rangoDe(p, c.ahora);
      const r = await buscarPagos(
        { cliente: null, desde: rango.desde, hasta: rango.hasta, medio: null, anulados: false, pagina: 1, fechasInvertidas: false },
        15,
      );
      return resumirCobros(r.filas, r.total, r.totales, rango);
    },
  }),
  definir({
    nombre: "proximos_viajes",
    descripcion: "Los viajes de un período: código, día de salida, origen, destino, unidad, chofer, cantidad de autos y estado.",
    propiedades: { periodo: periodo("Período de las salidas") },
    requeridas: ["periodo"],
    entrada: z.strictObject({ periodo: z.enum(PERIODOS) }),
    puede: () => true,
    async correr({ periodo: p }, c) {
      const rango = rangoDe(p, c.ahora);
      const a = await obtenerAgenda(rango.desde, rango.hasta);
      const unidad = new Map(a.unidades.map((u) => [u.id, u.nombre]));
      const chofer = new Map(a.choferes.map((x) => [x.id, x.nombre]));
      return resumirViajes(
        // La agenda trae también los viajes que siguen en la ruta: acá solo los que salen en el período.
        a.viajes
          .filter((v) => v.fecha_salida >= rango.desde && v.fecha_salida <= rango.hasta)
          .map((v) => ({
            ...v,
            unidad: v.unidad_id ? (unidad.get(v.unidad_id) ?? null) : null,
            chofer: v.chofer_id ? (chofer.get(v.chofer_id) ?? null) : null,
          })),
        rango,
      );
    },
  }),
  definir({
    nombre: "lugares_libres",
    descripcion: "Las próximas salidas que se ofrecen a los clientes, con los lugares libres de cada una y cuántos pedidos de lugar esperan respuesta.",
    propiedades: {},
    requeridas: [],
    entrada: z.strictObject({}),
    puede: (c) => c.funciones.has("proximas_salidas"),
    async correr() {
      const [salidas, pendientes] = await Promise.all([salidasVistaCliente(), pedidosDeLugar("pendientes")]);
      const publicadas = (salidas ?? []).filter((s) => s.motivo === null).slice(0, 8);
      const lugares = await Promise.all(publicadas.map((s) => lugaresDeViaje(s.viaje_id)));
      return resumirLugares(
        publicadas.map((s, i) => ({ ...s, libres: lugares[i]?.libres ?? null, capacidad: lugares[i]?.capacidad ?? null })),
        pendientes === null ? null : pendientes.length,
      );
    },
  }),
  definir({
    nombre: "buscar_auto",
    descripcion: "Busca un auto por patente o número de chasis (completo o una parte) y dice de qué cliente es y en qué viaje está.",
    propiedades: { texto: { type: "string", description: "La patente o el número de chasis, o una parte" } },
    requeridas: ["texto"],
    entrada: z.strictObject({ texto: z.string().trim().min(2).max(20) }),
    puede: () => true,
    async correr({ texto }) {
      const r = await buscarAutos(texto);
      if (!r.ok) throw new Error(r.error);
      return resumirAutos(
        r.autos.map((a) => ({ ...a, cliente: a.cliente.nombre })),
        texto,
        r.hayMas,
      );
    },
  }),
  definir({
    nombre: "resultados_mes",
    descripcion: "Cuántos viajes salieron, cuánto se facturó y cuánto se cobró en el mes (no es la ganancia).",
    propiedades: { periodo: periodo("Mes", MESES) },
    requeridas: ["periodo"],
    entrada: z.strictObject({ periodo: z.enum(["este_mes", "mes_pasado"]) }),
    puede: () => true,
    async correr({ periodo: p }, c) {
      const rango = rangoDe(p, c.ahora);
      const [anio, mes] = rango.desde.split("-").map(Number);
      return resumirResultados(await obtenerResultados({ anio, mes }), rango.texto);
    },
  }),
  definir({
    nombre: "ganancia",
    descripcion:
      "La ganancia real (precio de los autos menos gastos, chofer, mantenimiento y costos fijos) de un mes, o la de un viaje si se da su código (por ejemplo V-0012).",
    propiedades: {
      periodo: periodo("Mes, si se pregunta por la ganancia de un mes", MESES),
      viaje: { type: "string", description: "Código del viaje, por ejemplo «V-0012», si se pregunta por un viaje" },
    },
    requeridas: [],
    entrada: z.strictObject({ periodo: z.enum(["este_mes", "mes_pasado"]).optional(), viaje: z.string().trim().max(20).optional() }),
    puede: (c) => c.veGanancia && c.funciones.has("ganancia"),
    async correr({ periodo: p, viaje }, c) {
      if (!c.veGanancia) throw new Error("Sin permiso para ver la ganancia");
      if (viaje) {
        const encontrados = await buscarViajesPorCodigo(viaje);
        if (!encontrados || !encontrados.ok || encontrados.viajes.length !== 1) throw new Error(`No encontré el viaje «${viaje}».`);
        const [v] = await gananciaDeViajes({ viajeId: encontrados.viajes[0].id });
        if (!v) throw new Error(`No hay datos de ganancia del viaje «${viaje}».`);
        return resumirGananciaViaje({
          ...v,
          viaje_id: encontrados.viajes[0].id,
          margen: formatearMargen(v.margen),
          motivos: textoMotivos(v.motivos, { pendientes: v.gastos_pendientes, observados: v.gastos_observados }) || null,
        });
      }
      const rango = rangoDe(p ?? "este_mes", c.ahora);
      const mes = rango.desde.slice(0, 7);
      const ajustes = await ajustesGanancia();
      const [filas, mantenimientos, costosFijos] = await Promise.all([
        gananciaDeViajes({ desde: rango.desde, hasta: rango.hasta }, ajustes),
        mantenimientosDelPeriodo(rango.desde, rango.hasta),
        leerCostosFijos(),
      ]);
      const [g] = gananciaPorMes(filas, mantenimientos, [mes], (m) => costosDelMes(costosFijos, m, ajustes.cotizacionUsd));
      return resumirGananciaMes({ ...g, margen: formatearMargen(g.margen) }, nombreMes(mes, true));
    },
  }),
  definir({
    nombre: "gastos_periodo",
    descripcion: "Los gastos de los viajes (combustible, peajes, viáticos, otros) de un período, con el total por tipo y por chofer.",
    propiedades: { periodo: periodo("Período de los gastos") },
    requeridas: ["periodo"],
    entrada: z.strictObject({ periodo: z.enum(PERIODOS) }),
    puede: (c) => c.funciones.has("gastos"),
    async correr({ periodo: p }, c) {
      const rango = rangoDe(p, c.ahora);
      const gastos = await leerGastos({ desde: rango.desde, hasta: rango.hasta, unidad: null, chofer: null, tipo: null, revision: null, anulados: false });
      return resumirGastos(
        gastos.filter((g) => g.anulado_en === null),
        rango,
      );
    },
  }),
  definir({
    nombre: "choferes",
    descripcion:
      "Los choferes de la empresa: cuántos hay activos y, de cada uno, sus próximos viajes. Opcional: parte del nombre para ver solo ese. No trae teléfonos.",
    propiedades: { chofer: { type: "string", description: "Parte del nombre del chofer, por ejemplo «Juan». Vacío para todos." } },
    requeridas: [],
    entrada: z.strictObject({ chofer: z.string().trim().max(60).optional() }),
    puede: () => true,
    async correr({ chofer }, c) {
      // La configuración es del dueño: a la oficina se la manda al calendario, que sí puede ver.
      const enlace = c.rol === "dueno" ? { texto: "Ver choferes", href: "/configuracion/choferes" } : { texto: "Ver calendario", href: "/calendario" };
      return resumirChoferes(await obtenerChoferesConfig(), chofer ? chofer : null, enlace);
    },
  }),
  definir({
    nombre: "unidades",
    descripcion:
      "Las unidades (camiones y camionetas): tipo, cuántos autos lleva, chofer habitual, próximos viajes y, si la empresa lleva el mantenimiento, los controles vencidos o por vencer. Opcional: parte del nombre para ver solo esa.",
    propiedades: { unidad: { type: "string", description: "Parte del nombre de la unidad, por ejemplo «Mosquito 1». Vacío para todas." } },
    requeridas: [],
    entrada: z.strictObject({ unidad: z.string().trim().max(60).optional() }),
    puede: () => true,
    async correr({ unidad }, c) {
      const conMantenimiento = c.funciones.has("mantenimiento");
      const [unidades, avisos] = await Promise.all([obtenerUnidadesConfig(), conMantenimiento ? avisosDeMantenimiento(hoyEnArgentina(c.ahora)) : null]);
      const enlace = conMantenimiento
        ? { texto: "Ver mantenimiento", href: "/mantenimiento" }
        : c.rol === "dueno"
          ? { texto: "Ver unidades", href: "/configuracion/unidades" }
          : { texto: "Ver calendario", href: "/calendario" };
      return resumirUnidades(unidades, avisos, unidad ? unidad : null, enlace);
    },
  }),
  definir({
    nombre: "clientes",
    descripcion:
      "Los clientes de la empresa: cuántos hay (por tipo) y, de cada uno, cuántos viajes tiene (incluye los programados), la fecha de la última salida (puede ser futura) y cuánto debe y tiene vencido. Opcional: parte del nombre para ver solo ese. No trae teléfonos, mails ni notas.",
    propiedades: { cliente: { type: "string", description: "Parte del nombre del cliente, por ejemplo «Pérez». Vacío para todos." } },
    requeridas: [],
    entrada: z.strictObject({ cliente: z.string().trim().max(60).optional() }),
    puede: () => true,
    async correr({ cliente }) {
      return resumirClientes(await obtenerClientesResumen(), cliente ? cliente : null);
    },
  }),
  definir({
    nombre: "estado_viaje",
    descripcion:
      "Cuando la persona avisa que un viaje cambió (está retirando los autos, arrancó o salió, o entregó): arma una PROPUESTA de cambio de estado que la persona confirma con un botón. No cambia nada por sí sola. «viaje»: el código (por ejemplo «V-0012») o, si no lo dice, el destino o el origen.",
    propiedades: {
      viaje: { type: "string", description: "Código del viaje («V-0012») o, si no lo dijo, el destino u origen («Mendoza»)." },
      estado: { type: "string", enum: [...ESTADOS_PEDIDOS], description: "en_retiro: está retirando los autos. en_viaje: arrancó o salió. entregado: entregó." },
    },
    requeridas: ["viaje", "estado"],
    entrada: z.strictObject({ viaje: z.string().trim().min(1).max(60), estado: z.enum(ESTADOS_PEDIDOS as [string, ...string[]]) }),
    puede: () => true,
    async correr({ viaje, estado }, c) {
      const hacia = estado as (typeof ESTADOS_PEDIDOS)[number];
      const porCodigo = await buscarViajesPorCodigo(viaje);
      let candidatos: ViajeCandidato[];
      if (porCodigo) {
        if (!porCodigo.ok) throw new Error(porCodigo.error);
        // Primero el que tiene ese número hoy (el que lo tenía antes, solo si no hay otro).
        const actual = porCodigo.viajes.filter((v) => v.antes === null);
        candidatos = (actual.length ? actual : porCodigo.viajes).slice(0, 1);
      } else {
        // Sin código: los vivos de las últimas cuatro semanas y el mes que viene, por destino u origen.
        const hoy = hoyEnArgentina(c.ahora);
        const a = await obtenerAgenda(sumarDias(hoy, -28), sumarDias(hoy, 30));
        candidatos = candidatosPorLugar(a.viajes, viaje, hacia);
      }
      return armarPropuesta(candidatos, hacia, viaje);
    },
  }),
];

export type NombreHerramienta = (typeof HERRAMIENTAS)[number]["nombre"];
export const NOMBRES_HERRAMIENTAS: readonly string[] = HERRAMIENTAS.map((h) => h.nombre);

/** Las herramientas que puede usar quien pregunta, en el formato de la API. Siempre en el mismo orden (caché). */
export function herramientasPara(c: Contexto): Anthropic.Tool[] {
  return HERRAMIENTAS.filter((h) => h.puede(c)).map((h) => ({
    name: h.nombre,
    description: h.descripcion,
    input_schema: { type: "object" as const, properties: h.propiedades, required: h.requeridas, additionalProperties: false },
  }));
}

export type Corrida = { ok: true; resultado: Resultado } | { ok: false; error: string };

/**
 * Corre una herramienta que pidió el modelo. Si no existe, no está permitida para quien pregunta o la
 * entrada no es válida, devuelve un error (que el modelo ve como tal): nunca corre nada fuera de la lista.
 */
export async function correrHerramienta(nombre: string, entrada: unknown, c: Contexto): Promise<Corrida> {
  const h = HERRAMIENTAS.find((x) => x.nombre === nombre);
  if (!h || !h.puede(c)) return { ok: false, error: "Esa herramienta no está disponible." };
  const v = h.entrada.safeParse(entrada ?? {});
  if (!v.success) return { ok: false, error: "Los datos que mandaste para la herramienta no son válidos." };
  try {
    // El tipo de la entrada depende de cada herramienta; safeParse ya la validó con su propio esquema.
    return { ok: true, resultado: await (h.correr as (e: unknown, c: Contexto) => Promise<Resultado>)(v.data, c) };
  } catch (e) {
    const mensaje = e instanceof Error && e.message.length <= 120 && !/supabase|postgres|sql/i.test(e.message) ? e.message : "No pude leer esos datos.";
    // Solo el nombre: el mensaje puede traer texto que vino de la pregunta o del modelo.
    console.error("[asistente] herramienta", nombre, e instanceof Error ? e.name : "error");
    return { ok: false, error: mensaje };
  }
}

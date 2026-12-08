// Tablero de adopción de la plataforma (para quien administra TrakRoad, no para las empresas).
// La base devuelve números crudos (adopcion_plataforma); acá se arman las alertas, el embudo
// de activación y el semáforo de cada empresa. Los umbrales están todos juntos, abajo.
import { sumarDias } from "./formato";

export type Montos = { ARS?: number; USD?: number };

/** Sin nombres (la base no los devuelve): rol y orden dentro del rol ("Administrativo 2"). */
export type PersonaCruda = {
  rol: "dueno" | "administrativo";
  orden: number;
  activo: boolean;
  es_admin: boolean;
  llave: boolean;
  /** Último día que entró (sin límite de antigüedad). */
  ultimo: string | null;
  /** Días que entró en los últimos 60. */
  dias: string[];
};

export type EmpresaCruda = {
  id: string;
  nombre: string;
  creada: string;
  personas: PersonaCruda[];
  invitaciones: { rol: "dueno" | "administrativo"; vencida: boolean }[];
  semanas: { viajes: number; autos: number; cobros: number; recordatorios: number }[];
  primer: { viaje: string | null; cobro: string | null; recordatorio: string | null };
  ultimo: { viaje: string | null; cobro: string | null; entrega: string | null };
  recuperado_mes: Montos;
  recuperado_total: Montos;
  vencido: Montos;
  /** Autos vencidos hace 14 días, hace 7 y hoy. */
  vencidos: [number, number, number];
  dias_cobro_90: number | null;
  entregados_90: number;
  cobrados_90: number;
  /** Empresa de demo o ensayo: se muestra, pero sin alertas y al final. */
  es_prueba?: boolean;
};

export type AdopcionCruda = { hoy: string; semanas: string[]; empresas: EmpresaCruda[] };

/** Umbrales de las alertas: cambiarlos acá. */
export const UMBRALES = {
  /** Días sin entrar para avisar que alguien dejó de usar la app. */
  diasSinUso: 3,
  /** Días sin cargar viajes (Rovirosa hace ~15 por mes: una semana sin cargas es rara). */
  diasSinViajes: 7,
  /** Días sin registrar cobros habiendo entregas recientes. */
  diasSinCobros: 14,
  /** Ventana de "entregas recientes" para la alerta de cobros. */
  diasEntregasRecientes: 30,
  /** Una empresa más nueva que esto todavía no se juzga: "sin datos todavía". */
  diasDeGracia: 7,
} as const;

export type Gravedad = "grave" | "leve";
export type Alerta = { clave: string; gravedad: Gravedad; texto: string };
export type Semaforo = "rojo" | "amarillo" | "verde" | "nueva" | "prueba";

export type UsoPersona = {
  /** "Dueño", "Administrativo 2": la base no devuelve nombres de personas. */
  nombre: string;
  clave: string;
  rol: PersonaCruda["rol"];
  llave: boolean;
  dias7: number;
  dias30: number;
  ultimo: string | null;
  /** Días que entró en cada una de las semanas del tablero. */
  porSemana: number[];
};

export type PasoEmbudo = { clave: string; texto: string; hecho: boolean; fecha?: string | null };

export type EmpresaResumida = {
  id: string;
  nombre: string;
  creada: string;
  semaforo: Semaforo;
  alertas: Alerta[];
  personas: UsoPersona[];
  /** Personas de soporte (admins de plataforma) que no se cuentan. */
  soporte: number;
  embudo: PasoEmbudo[];
  semanas: EmpresaCruda["semanas"];
  recuperadoMes: Montos;
  recuperadoTotal: Montos;
  vencido: Montos;
  vencidos: EmpresaCruda["vencidos"];
  diasCobro90: number | null;
  /** % de autos entregados en 90 días que ya están cobrados (null sin entregas). */
  cobradosPct: number | null;
  viajes4: number;
  cobros4: number;
};

/** Días entre dos fechas "AAAA-MM-DD" (b − a). */
export function diasEntre(a: string, b: string): number {
  const ms = (f: string) => Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1, Number(f.slice(8, 10)));
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

const NOMBRE_ROL = { dueno: "dueño", administrativo: "administrativo" } as const;
const TITULO_ROL = { dueno: "Dueño", administrativo: "Administrativo" } as const;

/** Con varias personas del mismo rol, se numeran: "Administrativo 1", "Administrativo 2". */
export function usoDe(p: PersonaCruda, semanas: string[], hoy: string, numerar = false): UsoPersona {
  const dias = p.dias.filter((d) => d <= hoy);
  const desde7 = sumarDias(hoy, -6);
  const desde30 = sumarDias(hoy, -29);
  return {
    nombre: numerar ? `${TITULO_ROL[p.rol]} ${p.orden}` : TITULO_ROL[p.rol],
    clave: `${p.rol}-${p.orden}`,
    rol: p.rol,
    llave: p.llave,
    dias7: dias.filter((d) => d >= desde7).length,
    dias30: dias.filter((d) => d >= desde30).length,
    ultimo: p.ultimo && p.ultimo <= hoy ? p.ultimo : dias.length ? dias.reduce((a, b) => (b > a ? b : a)) : null,
    porSemana: semanas.map((lunes) => dias.filter((d) => d >= lunes && d < sumarDias(lunes, 7)).length),
  };
}

function hace(fecha: string | null, hoy: string): number {
  return fecha ? diasEntre(fecha, hoy) : Number.POSITIVE_INFINITY;
}

export function alertasDe(e: EmpresaCruda, personas: UsoPersona[], invitaciones: EmpresaCruda["invitaciones"], hoy: string): Alerta[] {
  const alertas: Alerta[] = [];
  const edad = diasEntre(e.creada, hoy);

  // Roles sin nadie: sin dueño o sin administrativo que use la app de verdad
  for (const rol of ["dueno", "administrativo"] as const) {
    if (personas.some((p) => p.rol === rol)) continue;
    const pendiente = invitaciones.some((i) => i.rol === rol && !i.vencida);
    const vencida = invitaciones.some((i) => i.rol === rol && i.vencida);
    alertas.push(
      pendiente
        ? { clave: `invitado_${rol}`, gravedad: "leve", texto: `Hay una invitación de ${NOMBRE_ROL[rol]} sin aceptar` }
        : vencida
          ? { clave: `vencida_${rol}`, gravedad: "grave", texto: `La invitación de ${NOMBRE_ROL[rol]} venció sin aceptarse: hay que volver a invitar` }
          : { clave: `sin_${rol}`, gravedad: "grave", texto: `No hay usuario ${NOMBRE_ROL[rol]}: nadie más que soporte entra con ese rol` },
    );
  }

  // Personas que dejaron de entrar (las nuevas, recién después de los días de gracia)
  if (edad >= UMBRALES.diasSinUso) {
    for (const p of personas) {
      const dias = hace(p.ultimo, hoy);
      if (dias >= UMBRALES.diasSinUso) {
        alertas.push({
          clave: `sin_uso_${p.clave}`,
          gravedad: "grave",
          texto: p.ultimo ? `${p.nombre} no entra hace ${dias} días` : `${p.nombre}: nunca entró`,
        });
      }
    }
  }

  if (edad >= UMBRALES.diasDeGracia && hace(e.ultimo.viaje, hoy) >= UMBRALES.diasSinViajes) {
    alertas.push({
      clave: "sin_viajes",
      gravedad: "grave",
      texto: e.ultimo.viaje ? `No se cargan viajes hace ${diasEntre(e.ultimo.viaje, hoy)} días` : "Todavía no cargaron ningún viaje",
    });
  }

  const entregasRecientes = hace(e.ultimo.entrega, hoy) <= UMBRALES.diasEntregasRecientes;
  if (entregasRecientes && hace(e.ultimo.cobro, hoy) >= UMBRALES.diasSinCobros) {
    alertas.push({
      clave: "sin_cobros",
      gravedad: "grave",
      texto: e.ultimo.cobro
        ? `Hay entregas recientes pero no se registran cobros hace ${diasEntre(e.ultimo.cobro, hoy)} días`
        : "Hay entregas pero nunca se registró un cobro",
    });
  }

  const [v14, v7, v0] = e.vencidos;
  if (v14 < v7 && v7 < v0) {
    alertas.push({ clave: "vencidos_crecen", gravedad: "leve", texto: `Los autos vencidos crecen: ${v14} → ${v7} → ${v0} en dos semanas` });
  }

  return alertas.sort((a, b) => (a.gravedad === b.gravedad ? 0 : a.gravedad === "grave" ? -1 : 1));
}

export function embudoDe(e: EmpresaCruda, personas: UsoPersona[]): PasoEmbudo[] {
  return [
    { clave: "empresa", texto: "Empresa creada", hecho: true, fecha: e.creada },
    { clave: "usuarios", texto: "Dueño y administrativo con usuario", hecho: ["dueno", "administrativo"].every((r) => personas.some((p) => p.rol === r)) },
    { clave: "viaje", texto: "Primer viaje cargado", hecho: !!e.primer.viaje, fecha: e.primer.viaje },
    { clave: "cobro", texto: "Primer cobro registrado", hecho: !!e.primer.cobro, fecha: e.primer.cobro },
    { clave: "recordatorio", texto: "Primer recordatorio de cobro", hecho: !!e.primer.recordatorio, fecha: e.primer.recordatorio },
    { clave: "llave", texto: "Face ID activado", hecho: personas.some((p) => p.llave) },
  ];
}

export function resumirEmpresa(e: EmpresaCruda, semanas: string[], hoy: string): EmpresaResumida {
  // Soporte (admins de plataforma) y usuarios desactivados no cuentan como uso de la empresa
  const cuentan = e.personas.filter((p) => p.activo && !p.es_admin);
  const repetido = (rol: PersonaCruda["rol"]) => cuentan.filter((p) => p.rol === rol).length > 1;
  const personas = cuentan.map((p, i) => {
    // Numeradas entre las que cuentan (soporte no ocupa el "Dueño 1")
    const orden = cuentan.slice(0, i + 1).filter((x) => x.rol === p.rol).length;
    return usoDe({ ...p, orden }, semanas, hoy, repetido(p.rol));
  });
  // Una empresa de prueba no necesita atención: sin alertas, aunque nadie la use
  const alertas = e.es_prueba ? [] : alertasDe(e, personas, e.invitaciones, hoy);
  const nueva = diasEntre(e.creada, hoy) < UMBRALES.diasDeGracia && !e.primer.viaje;
  const semaforo: Semaforo = e.es_prueba
    ? "prueba"
    : nueva
    ? "nueva"
    : alertas.some((a) => a.gravedad === "grave")
      ? "rojo"
      : alertas.length
        ? "amarillo"
        : "verde";
  const ultimas4 = e.semanas.slice(-4);
  return {
    id: e.id,
    nombre: e.nombre,
    creada: e.creada,
    semaforo,
    alertas,
    personas,
    soporte: e.personas.filter((p) => p.activo && p.es_admin).length,
    embudo: embudoDe(e, personas),
    semanas: e.semanas,
    recuperadoMes: e.recuperado_mes,
    recuperadoTotal: e.recuperado_total,
    vencido: e.vencido,
    vencidos: e.vencidos,
    diasCobro90: e.dias_cobro_90,
    cobradosPct: e.entregados_90 > 0 ? Math.round((e.cobrados_90 / e.entregados_90) * 100) : null,
    viajes4: ultimas4.reduce((s, x) => s + x.viajes, 0),
    cobros4: ultimas4.reduce((s, x) => s + x.cobros, 0),
  };
}

const ORDEN: Record<Semaforo, number> = { rojo: 0, amarillo: 1, verde: 2, nueva: 3, prueba: 4 };

/** Todas las empresas, las que necesitan atención primero y las de prueba al final. */
export function resumirAdopcion(a: AdopcionCruda): EmpresaResumida[] {
  return a.empresas.map((e) => resumirEmpresa(e, a.semanas, a.hoy)).sort((x, y) => ORDEN[x.semaforo] - ORDEN[y.semaforo]);
}

/** "Semana del 23/11" para el lunes "2026-11-23". */
export function nombreSemana(lunes: string): string {
  return `${lunes.slice(8, 10)}/${lunes.slice(5, 7)}`;
}

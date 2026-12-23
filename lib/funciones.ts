/**
 * Funcionalidades que se prenden y apagan por empresa desde el backoffice (migración
 * 20261228000000_funciones). El catálogo vive en la base; esta lista es la misma, para TypeScript.
 */
export const FUNCIONES = [
  "recordatorios",
  "gastos",
  "combustible",
  "ganancia",
  "mantenimiento",
  "constancia",
  "fotos",
  "calendario_google",
  "asistente_beta",
  "notificaciones",
  "tour",
  "primeros_pasos",
  "proximas_salidas",
] as const;

export type Funcion = (typeof FUNCIONES)[number];

export const esFuncion = (x: string): x is Funcion => (FUNCIONES as readonly string[]).includes(x);

/** El link del chofer tiene sentido si entrega con firma o carga gastos. */
export const linkChoferUtil = (activas: ReadonlySet<string>) => activas.has("constancia") || activas.has("gastos");

/** Lo que devuelve funciones_plataforma() para el backoffice (solo soporte con Face ID). */
export type FuncionCatalogo = {
  clave: string;
  nombre: string;
  descripcion: string;
  por_defecto: boolean;
  depende_de: string | null;
  apagada_global: boolean;
};
export type FuncionesPlataforma = {
  catalogo: FuncionCatalogo[];
  empresas: { id: string; nombre: string; es_prueba: boolean; fotos_obligatorias?: boolean; activas: string[]; elegidas: Record<string, boolean> }[];
  cambios: { en: string; empresa: string | null; funcion: string; activa: boolean; motivo?: string | null }[];
};

export type EstadoFuncion = {
  /** ¿La empresa la tiene funcionando? (interruptor propio, general y dependencias) */
  activa: boolean;
  /** El interruptor de la empresa: lo que cambia el botón. */
  propia: boolean;
  /** true: soporte la eligió para esta empresa; false: sigue lo que viene por defecto. */
  elegida: boolean;
  /** Por qué está apagada, en palabras (null si anda). */
  motivo: string | null;
};

/** Estado de una funcionalidad en una empresa, para mostrarla en el backoffice. */
export function estadoFuncion(f: FuncionCatalogo, empresa: FuncionesPlataforma["empresas"][number], catalogo: FuncionCatalogo[]): EstadoFuncion {
  const elegida = typeof empresa.elegidas[f.clave] === "boolean";
  const propia = elegida ? empresa.elegidas[f.clave] : f.por_defecto;
  const activa = empresa.activas.includes(f.clave);
  let motivo: string | null = null;
  if (!activa) {
    if (f.apagada_global) motivo = "Apagada para todas las empresas";
    else if (!propia) motivo = "Apagada";
    else {
      const base = catalogo.find((c) => c.clave === f.depende_de);
      motivo = base ? `Apagada porque «${base.nombre}» está apagada` : "Apagada";
    }
  }
  return { activa, propia, elegida, motivo };
}

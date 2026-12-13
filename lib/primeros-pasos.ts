// Primeros pasos: la tarjeta «Empezá a usar TrakRoad» del Inicio. La base decide qué pasos le
// tocan a cada uno y cuáles ya hizo (mis_primeros_pasos); acá están los textos y adónde lleva
// cada paso.
import { z } from "zod";

export const CLAVES_PASO = ["llave", "avisos", "mover_viaje", "recordatorio", "viaje", "link_chofer", "cobro", "recibo", "gasto"] as const;
export type ClavePaso = (typeof CLAVES_PASO)[number];

export type TextoPaso = { titulo: string; detalle: string; href: string };

export const PASOS: Record<ClavePaso, TextoPaso> = {
  llave: { titulo: "Activá Face ID", detalle: "Entrás con la cara o la huella, sin contraseña.", href: "/mas/seguridad" },
  avisos: { titulo: "Prendé los avisos", detalle: "Te enterás de cobros y viajes sin abrir la app.", href: "/mas/notificaciones" },
  mover_viaje: { titulo: "Marcá la salida de un viaje", detalle: "Deslizá «Empezó el viaje» cuando sale el camión.", href: "/viajes" },
  recordatorio: { titulo: "Reclamá un cobro", detalle: "Un toque y el WhatsApp sale escrito.", href: "/cobros?ver=vencidos" },
  viaje: { titulo: "Cargá el primer viaje", detalle: "Ruta, fecha, unidad y los autos.", href: "/viajes/nuevo" },
  link_chofer: { titulo: "Mandale el link al chofer", detalle: "Entra al viaje y entrega con firma, sin usuario.", href: "/viajes" },
  cobro: { titulo: "Registrá el primer cobro", detalle: "Con su comprobante, auto por auto.", href: "/cobros/nuevo" },
  recibo: { titulo: "Hacé el recibo de un cobro", detalle: "Desde Cobros: lo mandás por WhatsApp o lo bajás en PDF.", href: "/cobros" },
  gasto: { titulo: "Revisá un gasto", detalle: "Aprobá u observá lo que cargó el chofer.", href: "/gastos" },
};

export type Paso = TextoPaso & { clave: ClavePaso; hecho: boolean };
export type PrimerosPasos = { pasos: Paso[]; hechos: number; total: number; completo: boolean };

const respuesta = z.object({
  oculto: z.boolean(),
  pasos: z.array(z.object({ clave: z.string(), hecho: z.boolean() })),
});

/**
 * Lo que devuelve la base, listo para mostrar. null = no hay tarjeta: la base no la manda
 * (chofer, funcionalidad apagada), ya la ocultó, la respuesta no se entiende o no hay pasos.
 * Un paso desconocido (la base es más nueva que la app) se saltea.
 */
export function leerPrimerosPasos(dato: unknown): PrimerosPasos | null {
  const r = respuesta.safeParse(dato);
  if (!r.success || r.data.oculto) return null;
  const pasos: Paso[] = r.data.pasos
    .filter((p): p is { clave: ClavePaso; hecho: boolean } => (CLAVES_PASO as readonly string[]).includes(p.clave))
    .map((p) => ({ ...PASOS[p.clave], clave: p.clave, hecho: p.hecho }));
  if (pasos.length === 0) return null;
  const hechos = pasos.filter((p) => p.hecho).length;
  return { pasos, hechos, total: pasos.length, completo: hechos === pasos.length };
}

/** El primero sin hacer: el que se destaca como «lo que sigue». */
export function siguientePaso(pp: PrimerosPasos): Paso | null {
  return pp.pasos.find((p) => !p.hecho) ?? null;
}

/** La app abierta quedó de una publicación anterior: el servidor responde otra versión. */
export function hayVersionNueva(actual: string | undefined, publicada: unknown): boolean {
  return Boolean(actual) && typeof publicada === "string" && publicada.length > 0 && publicada !== actual;
}

/** Cada cuánto se vuelve a preguntar con la app a la vista, y el mínimo entre dos preguntas. */
export const CADA_MS = 15 * 60 * 1000;
export const MINIMO_MS = 60 * 1000;

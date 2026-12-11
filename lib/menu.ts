/**
 * Menú de la computadora: abierto (240 px con nombres) o cerrado (barra de íconos de 64 px).
 * La elección queda en esta computadora (localStorage: comodidad de cada uno, no un dato).
 * Sin elección guardada: cerrado en pantallas de menos de 1280 px (notebooks chicas), abierto en
 * las más anchas. El estado vive en <html data-menu="cerrado">, así el CSS lo aplica sin esperar a React.
 */
export const CLAVE_MENU = "trakroad.menu";
export const ANCHO_MENU_ABIERTO = 1280;

/** ¿Arranca cerrado? Guardado manda; si no hay nada guardado, depende del ancho. */
export function menuCerradoInicial(guardado: string | null, ancho: number): boolean {
  if (guardado === "cerrado") return true;
  if (guardado === "abierto") return false;
  return ancho < ANCHO_MENU_ABIERTO;
}

/**
 * Script que corre antes de pintar la pantalla: sin él, el menú aparecería abierto y se cerraría
 * un instante después (parpadeo). Si el navegador no deja leer el almacenamiento, queda por ancho.
 */
export function scriptMenu(): string {
  return `(function(){var g=null;try{g=localStorage.getItem(${JSON.stringify(CLAVE_MENU)})}catch(e){}var c=g==="cerrado"||(g!=="abierto"&&window.innerWidth<${ANCHO_MENU_ABIERTO});if(c)document.documentElement.dataset.menu="cerrado";else delete document.documentElement.dataset.menu})();`;
}

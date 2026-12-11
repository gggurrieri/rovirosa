/**
 * Tour guiado: 3 a 5 pasos por pantalla que señalan una parte y la explican en una o dos líneas.
 * Arranca solo la primera vez que alguien entra a la pantalla en ese dispositivo y se repite con «?».
 * Se prende y apaga por empresa desde el backoffice (funcionalidad «tour», 20270107000000_tour).
 *
 * Cada paso señala lo primero visible que coincide con `selector`: si no está (otro rol, una
 * funcionalidad apagada, una lista vacía o es la versión de la computadora), el paso no aparece.
 * `extra` suma una frase solo si su parte está en pantalla (p. ej. «Recordar»).
 */
export type PasoTour = {
  selector: string;
  titulo: string;
  texto: string;
  extra?: { selector: string; texto: string };
};

export const TOURS = {
  inicio: [
    {
      selector: "nav[aria-label='Tu día']",
      titulo: "Tu día de un vistazo",
      texto: "Cuántos viajes salen hoy, cuántos están en la ruta y cuántos hay esta semana. Tocá cualquiera para verlos.",
    },
    {
      selector: "#atencion",
      titulo: "Lo que no puede esperar",
      texto: "Viajes que no salieron, clientes para reclamar por WhatsApp y a quién llamar. Si no aparece nada, está todo al día.",
    },
    {
      selector: "section[aria-label='Plata']",
      titulo: "Cuánto te deben",
      texto: "Lo que falta cobrar y lo que ya está vencido. Tocalo para ir a Cobros.",
    },
    {
      selector: "section[aria-label='Resultados del mes']",
      titulo: "Cómo viene el mes",
      texto: "Facturado, cobrado y la plata vieja que se recuperó. Con las flechas mirás otros meses.",
    },
    {
      selector: "[data-tour-ayuda]",
      titulo: "Cuando tengas dudas",
      texto: "Tocá «?» arriba de cada pantalla y te la explicamos de nuevo.",
    },
  ],
  viajes: [
    {
      selector: "[data-tour='nuevo-viaje']",
      titulo: "Cargá un viaje",
      texto: "Origen, destino, fecha y los autos, cada uno con su precio y su cliente.",
    },
    {
      selector: "section[aria-label='Filtros']",
      titulo: "Encontrá rápido",
      texto: "Buscá por ruta, cliente, unidad o número, o filtrá por cobro y fechas.",
    },
    {
      selector: "[data-tour='lista-viajes']",
      titulo: "Tus viajes",
      texto: "Tocá un viaje para ver sus autos, cobros y entregas.",
    },
    {
      selector: "[data-tour='exportar']",
      titulo: "Llevalo a Excel",
      texto: "Baja lo que estás viendo, con los mismos filtros.",
    },
  ],
  viaje: [
    {
      selector: "[data-tour='estado']",
      titulo: "En qué está",
      texto: "Programado → En retiro → En viaje → Entregado → Cerrado.",
    },
    {
      selector: "section[aria-label='Acción principal']",
      titulo: "El próximo paso",
      texto: "Deslizá para avisar que empezó el viaje o para marcar la entrega. Un gesto y listo.",
    },
    {
      selector: "section[aria-label='Entregas con firma']",
      titulo: "El link del chofer",
      texto: "Mandáselo por WhatsApp: el chofer saca las fotos, entrega con firma y carga los gastos. No necesita usuario y no ve precios.",
    },
    {
      selector: "[data-tour='autos']",
      titulo: "Cada auto, su cobro",
      texto: "Precio, cobrado y saldo por auto, aunque sean de clientes distintos. Desde acá registrás el pago.",
    },
    {
      selector: "section[aria-label='Más acciones del viaje']",
      titulo: "Si algo cambia",
      texto: "Editá el viaje: cada cambio queda en el historial con quién, qué y cuándo.",
    },
  ],
  cobros: [
    {
      selector: "[data-tour='registrar-pago']",
      titulo: "Cuando te pagan",
      texto: "Elegí el cliente, poné el monto y sumá el comprobante. Un pago puede cubrir varios autos; si sobra, queda como saldo a favor.",
    },
    {
      selector: "[data-tour='quien-debe']",
      titulo: "Quién te debe",
      texto: "Primero los vencidos.",
      extra: { selector: "[data-tour='quien-debe'] [data-recordar]", texto: "Con «Recordar» le mandás el mensaje por WhatsApp con un toque." },
    },
    {
      selector: "[data-tour='ultimos-pagos']",
      titulo: "Lo que entró",
      texto: "Cada pago tiene su recibo para mandarle al cliente. Si te equivocaste, se anula con un motivo y no se borra.",
    },
  ],
} satisfies Record<string, PasoTour[]>;

export type IdTour = keyof typeof TOURS;

/** A partir de este ancho el tour es el de la computadora (el mismo corte que el menú lateral). */
export const ANCHO_COMPUTADORA = 1024;

/** Qué tours ya vio esta persona, en este dispositivo: el del celular y el de la compu son distintos. */
export const claveTour = (id: IdTour, computadora: boolean) => `trakroad.tour.${id}.${computadora ? "computadora" : "celular"}`;

/** El texto del paso, con la frase extra solo si su parte está en pantalla. */
export const textoPaso = (paso: PasoTour, conExtra: boolean) => (paso.extra && conExtra ? `${paso.texto} ${paso.extra.texto}` : paso.texto);

/**
 * Dónde va la tarjeta: debajo de lo señalado si entra, si no arriba; y si tampoco, pegada abajo de
 * la pantalla (en el celular, sobre la barra de abajo). Horizontalmente, alineada y sin salirse.
 */
export function ubicarTarjeta(
  r: { top: number; bottom: number; left: number },
  tarjeta: { ancho: number; alto: number },
  pantalla: { ancho: number; alto: number },
  margen = 12,
): { top: number; left: number } {
  const left = Math.min(Math.max(r.left, margen), Math.max(margen, pantalla.ancho - tarjeta.ancho - margen));
  if (r.bottom + margen + tarjeta.alto <= pantalla.alto - margen) return { top: r.bottom + margen, left };
  if (r.top - margen - tarjeta.alto >= margen) return { top: r.top - margen - tarjeta.alto, left };
  return { top: Math.max(margen, pantalla.alto - tarjeta.alto - margen), left };
}

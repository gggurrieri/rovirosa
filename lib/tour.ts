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
      texto: "Viajes que no salieron, cobros para reclamar y a quién llamar. Si no aparece nada, está todo al día.",
    },
    {
      selector: "section[aria-label='Plata']",
      titulo: "Cuánto te deben",
      texto: "Lo que falta cobrar y lo que ya está vencido. Tocalo para ir a Cobros.",
    },
    {
      selector: "section[aria-label='Resultados del mes']",
      titulo: "Cómo viene el mes",
      texto: "Lo facturado, lo cobrado y la plata vieja que se recuperó en el mes. Con las flechas mirás otros meses.",
    },
    {
      selector: "[data-tour-ayuda]",
      titulo: "Cuando tengas dudas",
      texto: "Donde veas «?», tocalo y te explicamos esa pantalla de nuevo.",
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
      texto: "Programado → En retiro → En viaje → Entregado → Cerrado. Si cambia la fecha queda Reprogramado, y si no se hace, Cancelado.",
    },
    {
      selector: "section[aria-label='Acción principal']",
      titulo: "El próximo paso",
      texto: "Acá está lo que sigue según el estado: empezar el viaje, entregar los autos o cerrarlo.",
    },
    {
      selector: "[data-tour='link-chofer']",
      titulo: "El link del chofer",
      texto: "Armalo y mandáselo por WhatsApp: el chofer completa lo suyo desde el celular, sin usuario y sin ver precios.",
    },
    {
      selector: "[data-tour='autos']",
      titulo: "Cada auto, su cobro",
      texto: "Precio, cobrado y saldo por auto, aunque sean de clientes distintos. Si falta cobrar, desde acá registrás el pago.",
    },
    {
      selector: "section[aria-label='Más acciones del viaje']",
      titulo: "Si algo cambia",
      texto: "Editá el viaje sin miedo: cada cambio queda registrado con quién, qué y cuándo.",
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
  clientes: [
    {
      selector: "main a[href='/clientes/nuevo']",
      titulo: "Sumá un cliente",
      texto: "Con el nombre y el WhatsApp alcanza. También lo podés crear al cargar un viaje.",
    },
    {
      selector: "nav[aria-label='Ver']",
      titulo: "Los que te deben",
      texto: "Con «Con deuda» ves primero a quien más te debe. Los inactivos no se borran: quedan guardados.",
    },
    {
      selector: "[data-tour='lista-clientes']",
      titulo: "La ficha de cada uno",
      texto: "Tocá un cliente para ver sus viajes, pagos y saldo. El borde rojo marca que tiene plata vencida.",
    },
  ],
  gastos: [
    {
      selector: "section[aria-label='Resumen de gastos']",
      titulo: "Cuánto se gastó",
      texto: "Combustible, peajes y viáticos de las fechas elegidas. «Sin revisar» y «Sin foto» te dicen qué falta controlar.",
    },
    {
      selector: "[data-tour='combustible']",
      titulo: "Combustible bajo control",
      texto: "Cuando el viaje termina, compara lo cargado contra lo esperado para esa ruta y esa unidad.",
    },
    {
      selector: "[data-tour='lista-gastos']",
      titulo: "Revisá cada gasto",
      texto: "Los carga el chofer desde su link o la oficina desde el viaje. Aprobalo, observalo con una nota o anulalo con motivo.",
    },
    {
      selector: "main a[href='/gastos/costos-fijos']",
      titulo: "Costos fijos",
      texto: "Seguro, patente, GPS: se cargan una vez y se descuentan de la ganancia de cada mes.",
    },
  ],
  calendario: [
    {
      selector: "nav[aria-label='Día']",
      titulo: "Elegí el día",
      texto: "Hoy, mañana o cualquier fecha.",
    },
    {
      selector: "[data-tour='calendario']",
      titulo: "Quién está libre",
      texto: "Cada unidad, día por día: sus viajes, sus bloqueos y lo que queda libre para cargar un viaje.",
    },
    {
      selector: "nav[aria-label='Vista']",
      titulo: "Dos semanas o el mes",
      texto: "Cambiá la vista y movete con las flechas.",
    },
    {
      selector: "section[aria-label='Choques']",
      titulo: "Choques",
      texto: "Si un viaje cae sobre un bloqueo o sobre otro viaje, aparece acá para reasignarlo.",
    },
    {
      selector: "main a[href^='/calendario/bloquear']",
      titulo: "Bloqueá una unidad",
      texto: "Service, VTV o el franco de un chofer: así nadie le carga un viaje encima.",
    },
  ],
  mantenimiento: [
    {
      selector: "[data-tour='unidades-mantenimiento']",
      titulo: "Cada unidad",
      texto: "Sus km, lo próximo que le toca y lo gastado en el año.",
    },
    {
      selector: "[data-tour='aviso-mantenimiento']",
      titulo: "Los avisos",
      texto: "Cuando algo vence o está por vencer, aparece acá. Al dueño también le avisa en Inicio.",
    },
    {
      selector: "[data-tour='unidades-mantenimiento'] a",
      titulo: "Entrá a una unidad",
      texto: "Armá su plan (service, VTV, seguro) y registrá lo que se hizo, con la foto de la factura.",
    },
  ],
  metricas: [
    {
      selector: "section[aria-label='Resumen']",
      titulo: "La foto de la cobranza",
      texto: "Lo recuperado este mes, lo que falta cobrar, lo vencido y cuántos días tardan en pagarte.",
    },
    {
      selector: "section[aria-label='Recuperado por mes']",
      titulo: "Plata recuperada",
      texto: "Lo que entró de autos que ya estaban vencidos: la plata que se rescató, mes a mes.",
    },
    {
      selector: "section[aria-label='Quién debe más']",
      titulo: "A quién llamar",
      texto: "Los 5 clientes que más deben. Tocá uno para registrar su pago.",
    },
    {
      selector: "section[aria-label='Ganancia por mes']",
      titulo: "Ganancia real",
      texto: "Lo que dejó cada mes después de gastos, chofer, mantenimiento y costos fijos. En rojo, los meses con pérdida.",
    },
  ],
  configuracion: [
    {
      selector: "main li > a[href='/configuracion/tarifas']",
      titulo: "Tarifas",
      texto: "El precio de cada ruta, para no escribirlo en cada viaje. Se pueden importar desde Excel.",
    },
    {
      selector: "main li > a[href='/configuracion/unidades']",
      titulo: "Unidades y choferes",
      texto: "Los camiones y la camioneta; abajo, los choferes. Lo que dejás de usar se desactiva, no se borra.",
    },
    {
      selector: "main li > a[href='/configuracion/empresa']",
      titulo: "Tu empresa",
      texto: "Los datos de la empresa y a los cuántos días un cobro pasa a vencido.",
    },
    {
      selector: "main li > a[href='/mas/datos-cobro']",
      titulo: "Datos para cobrar",
      texto: "El alias y el CBU que van en los recordatorios por WhatsApp.",
    },
  ],
  mas: [
    {
      selector: "section[aria-label='Tu cuenta']",
      titulo: "Tu cuenta",
      texto: "Con qué usuario entraste y con qué rol.",
    },
    {
      selector: "main li > a[href='/mas/seguridad']",
      titulo: "Entrá con Face ID",
      texto: "Sin contraseña, y elegí cuándo se bloquea la app si no la usás.",
    },
    {
      selector: "main li > a[href='/mas/notificaciones']",
      titulo: "Avisos al celular",
      texto: "Elegí qué avisos te llegan: cobros vencidos, viajes que salen y más.",
    },
    {
      selector: "main li > a[href='/mas/usuarios']",
      titulo: "Tu equipo",
      texto: "Invitá a la oficina o desactivá un usuario. Nada se borra.",
    },
    {
      selector: "main li > a[href='/mas/exportar']",
      titulo: "Tus datos son tuyos",
      texto: "Bajá todo en planillas de Excel cuando quieras.",
    },
  ],
} satisfies Record<string, PasoTour[]>;

export type IdTour = keyof typeof TOURS;

/** A partir de este ancho el tour es el de la computadora (el mismo corte que el menú lateral). */
export const ANCHO_COMPUTADORA = 1024;

/**
 * Qué pasos de un tour ya vio esta persona en este dispositivo (el del celular y el de la compu son
 * distintos). Con el usuario en la clave, en una compu compartida cada uno ve el suyo.
 */
export const claveTour = (id: IdTour, computadora: boolean, usuario = "") =>
  `trakroad.tour.${id}.${computadora ? "computadora" : "celular"}${usuario ? `.${usuario}` : ""}`;

/** Lo guardado → títulos vistos. Un valor que no es una lista (versión vieja) cuenta como «todo visto». */
export function pasosVistos(guardado: string | null): Set<string> | "todos" {
  if (!guardado) return new Set();
  try {
    const v: unknown = JSON.parse(guardado);
    if (Array.isArray(v)) return new Set(v.filter((x): x is string => typeof x === "string"));
  } catch {
    // no es JSON
  }
  return "todos";
}

/**
 * Qué pasos ofrecer solos al entrar: los que están en pantalla y todavía no se vieron. Así, quien
 * entró con la cuenta vacía ve después «Tus viajes» o «Recordar» cuando aparecen.
 */
export function pasosNuevos<T extends { titulo: string }>(enPantalla: T[], vistos: Set<string> | "todos"): T[] {
  if (vistos === "todos") return [];
  return enPantalla.filter((p) => !vistos.has(p.titulo));
}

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

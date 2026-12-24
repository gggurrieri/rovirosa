// «Ayuda para entrar» (/ayuda): temas fijos para quien no puede entrar, sin sesión.
// Es contenido, no lógica: cada texto describe lo que el código hace de verdad (lib/bloqueo.ts,
// app/recuperar, lib/usuarios.ts, el link del chofer). Si cambia eso, cambia acá.
// La lista de claves es la misma que public.temas_ayuda() (migración 20270112000000): lo
// controla lib/ayuda.test.ts.

export type Accion = {
  texto: string;
  href: string;
  secundaria?: boolean;
  /** Solo si llegó desde la pantalla de bloqueo (sin sesión, /desbloquear manda al ingreso). */
  soloDesbloqueo?: true;
};

export type TemaAyuda = {
  clave: string;
  icono: string;
  titulo: string;
  detalle: string;
  pasos: string[];
  nota?: string;
  acciones: Accion[];
  /** En vez de pasos fijos, los pasos para instalar según el celular. */
  instalar?: true;
};

export const TEMAS: TemaAyuda[] = [
  {
    clave: "entrar",
    icono: "🔑",
    titulo: "No puedo entrar",
    detalle: "Me dice que el email o la contraseña no son correctos",
    pasos: [
      "Revisá el email letra por letra: tiene que ser el mismo con el que te invitaron.",
      "Revisá la contraseña: las mayúsculas cuentan.",
      "Si dice «Hubo demasiados intentos», esperá unos minutos y probá de nuevo.",
      "¿Sigue sin andar? Elegí una contraseña nueva.",
    ],
    nota: "Si dice que tu email todavía no está confirmado, abrí el mail de confirmación y tocá el link. Si entrás y dice que tu usuario está desactivado, pedile al dueño de tu empresa que te reactive en Más → Usuarios.",
    acciones: [
      { texto: "Elegir una contraseña nueva", href: "/recuperar" },
      { texto: "Probar de nuevo", href: "/login?salida=1", secundaria: true },
    ],
  },
  {
    clave: "contrasena",
    icono: "🔒",
    titulo: "Olvidé mi contraseña",
    detalle: "Elegí una nueva con un link por mail",
    pasos: [
      "Tocá «Elegir una contraseña nueva», escribí tu email y tocá «Mandarme el link».",
      "Abrí el mail y tocá «Elegir mi contraseña nueva». El link vence en una hora y sirve una sola vez.",
      "Si te llegó más de uno, usá el último.",
      "Tocá «Continuar» y elegí la nueva (10 caracteres o más). Tenés 15 minutos.",
    ],
    nota: "Si usás Face ID o huella, sigue andando: cambiar la contraseña no lo borra.",
    acciones: [
      { texto: "Elegir una contraseña nueva", href: "/recuperar" },
      { texto: "No me llegó el mail", href: "/ayuda/mail", secundaria: true },
    ],
  },
  {
    clave: "faceid",
    icono: "🙂",
    titulo: "Face ID o huella no anda",
    detalle: "O cambié de celular",
    pasos: [
      "Entrá con tu email y contraseña: siempre funciona, aunque Face ID falle.",
      "Si en Inicio te ofrece Face ID, tocá «Activar Face ID».",
      "Si no te lo ofrece: Más → Face ID y bloqueo → «Activar» en este equipo (te pide la contraseña).",
      "¿Perdiste el celular viejo? En esa misma pantalla, quitá la llave de ese equipo.",
    ],
    nota: "En cada celular nuevo hay que activarlo de nuevo. El celular tiene que tener Face ID, huella o código prendido. TrakRoad no guarda tu cara ni tu huella.",
    acciones: [
      { texto: "Entrar con email y contraseña", href: "/login?salida=1" },
      { texto: "Olvidé mi contraseña", href: "/ayuda/contrasena", secundaria: true },
    ],
  },
  {
    clave: "bloqueo",
    icono: "⏱️",
    titulo: "Se me bloqueó la pantalla",
    detalle: "Pide Face ID después de un rato sin usarla",
    pasos: [
      "Es normal: se bloquea cuando no la usás por un rato, para que nadie vea tus números.",
      "Tocá «Desbloquear» (con Face ID, huella o lo que use tu equipo) y seguís donde estabas.",
      "Si no anda, tocá «Entrar con email y contraseña». Lo que no guardaste se pierde.",
      "Los minutos los elige el dueño en Más → Face ID y bloqueo. También se puede apagar.",
    ],
    nota: "Solo se bloquea en los equipos donde activaste Face ID o huella.",
    acciones: [
      { texto: "Volver a desbloquear", href: "/desbloquear", soloDesbloqueo: true },
      { texto: "Face ID no anda", href: "/ayuda/faceid", secundaria: true },
    ],
  },
  {
    clave: "mail",
    icono: "📭",
    titulo: "No me llegó el mail",
    detalle: "El de la contraseña o el de confirmación",
    pasos: [
      "Esperá dos minutos: a veces tarda.",
      "Buscalo en Spam, Promociones o Correo no deseado.",
      "Si pediste varios, usá el último: los anteriores ya no sirven.",
      "Fijate que el email esté bien escrito. Si estaba mal, pedilo de nuevo (esperá un minuto entre pedido y pedido).",
    ],
    nota: "La invitación no llega por mail: el dueño de tu empresa te la manda por WhatsApp. Vence a los 7 días; si venció, pedile que te invite de nuevo. Si nunca te llegó el de confirmación, probá pedir un link de contraseña nueva con ese email.",
    acciones: [
      { texto: "Pedir otro link de contraseña", href: "/recuperar" },
      { texto: "Cómo me doy de alta", href: "/ayuda/alta", secundaria: true },
    ],
  },
  {
    clave: "alta",
    icono: "✉️",
    titulo: "¿Cómo me doy de alta?",
    detalle: "Se entra con invitación de tu empresa",
    pasos: [
      "A TrakRoad se entra con invitación: te invita el dueño de tu empresa.",
      "El dueño entra a Más → Usuarios, carga tu nombre, email y rol, y te manda el link por WhatsApp.",
      "Abrí el link y creá tu usuario con ese mismo email (contraseña de 10 caracteres o más).",
      "Abrí el mail de confirmación, tocá el link y entrá.",
    ],
    nota: "La invitación vence a los 7 días. Si sos chofer, no necesitás usuario.",
    acciones: [
      { texto: "Ya me invitaron: crear mi usuario", href: "/registro" },
      { texto: "Ya tengo usuario: entrar", href: "/login?salida=1", secundaria: true },
      { texto: "Soy chofer", href: "/ayuda/chofer", secundaria: true },
    ],
  },
  {
    clave: "chofer",
    icono: "🚚",
    titulo: "Soy chofer",
    detalle: "No necesitás usuario ni contraseña",
    pasos: [
      "No necesitás usuario ni contraseña.",
      "La oficina te manda por WhatsApp el link de cada viaje: abrilo desde ahí.",
      "En el link confirmás el retiro y la entrega (con fotos y firma) y cargás los gastos con foto del ticket, si tu empresa los usa.",
      "Si dice que el link no sirve, pedile uno nuevo a quien te mandó el viaje.",
    ],
    nota: "El link deja de andar unos días después de la llegada, o cuando el viaje se cierra o se cancela.",
    acciones: [],
  },
  {
    clave: "instalar",
    icono: "📲",
    titulo: "Instalar TrakRoad en el celular",
    detalle: "Un ícono en la pantalla, como una app",
    pasos: [],
    nota: "Queda el ícono en la pantalla y se abre de un toque. Después entrá con tu email y contraseña.",
    acciones: [{ texto: "Entrar", href: "/login?salida=1" }],
    instalar: true,
  },
  {
    clave: "empresa",
    icono: "🏢",
    titulo: "Quiero TrakRoad para mi empresa",
    detalle: "Cómo se suma una transportista",
    pasos: [
      "Hoy TrakRoad funciona por invitación, en prueba con pocas transportistas.",
      "Todavía no se puede dar de alta una empresa desde acá.",
      "Si tu empresa ya usa TrakRoad, pedile al dueño que te invite.",
    ],
    acciones: [{ texto: "Cómo me doy de alta", href: "/ayuda/alta" }],
  },
];

export const CLAVES_TEMAS = TEMAS.map((t) => t.clave);
export const temaPorClave = (clave: string) => TEMAS.find((t) => t.clave === clave) ?? null;

/** Desde qué pantalla se llegó (lo único que se mide además del tema). */
export const DESDE = ["login", "registro", "desbloquear", "recuperar", "directo"] as const;
export type Desde = (typeof DESDE)[number];
export const desdeValido = (v: unknown): Desde => (DESDE as readonly unknown[]).includes(v) && v !== undefined ? (v as Desde) : "directo";

/** Un link dentro de la ayuda conserva desde dónde se llegó (y, desde el bloqueo, a qué pantalla volver). */
export function conDesde(href: string, desde: Desde, volver?: string | null): string {
  if (!href.startsWith("/ayuda") || desde === "directo") return href;
  const extra = desde === "desbloquear" && volver && volver !== "/" ? `&volver=${encodeURIComponent(volver)}` : "";
  return `${href}${href.includes("?") ? "&" : "?"}desde=${desde}${extra}`;
}

/** «Volver a desbloquear»: a /desbloquear, que al desbloquear vuelve a la pantalla donde estaba. */
export const destinoDesbloquear = (volver: string | null) => (volver && volver !== "/" ? `/desbloquear?volver=${encodeURIComponent(volver)}` : "/desbloquear");

/** Clave de voto que devuelve la base (uuid). Cualquier otra cosa se descarta. */
export const claveVoto = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : null);

/** Robots y vistas previas de links: abren la página pero no son una persona pidiendo ayuda. */
export const esRobot = (ua: string | null) => !ua || /bot|crawl|spider|preview|whatsapp|facebookexternalhit|telegram|slack|discord/i.test(ua);

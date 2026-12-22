// Mandarle la constancia al cliente por WhatsApp o mail, sin servicios pagos: se abre WhatsApp o la
// app de mail del usuario con el mensaje armado, y la persona lo manda. Funciones puras (sirven en
// el navegador y en el servidor); el texto del mail está en lib/constancias.ts (mailCliente).

import { ZONA_HORARIA } from "./formato";
import { linkWhatsAppA, normalizarWhatsApp } from "./recordatorio";

export type CanalEnvio = "whatsapp" | "mail";
export type EnvioConstancia = { canal: CanalEnvio; enviado_en: string; nombre: string | null };

/**
 * La misma regla que el CHECK clientes_email_formato de la base (20270120000000): solo letras,
 * números y . _ + ' - antes de la @, y un dominio con punto. Nada de ? & , ; espacios o saltos que
 * agregarían destinatarios o parámetros a un mailto: (Ley 25.326: no mandarle datos a un tercero).
 */
const EMAIL = /^[A-Za-z0-9._+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const emailValido = (email: string | null | undefined): email is string => typeof email === "string" && email.length <= 254 && EMAIL.test(email);

const codificar = (t: string) => encodeURIComponent(t.replace(/\r?\n/g, "\r\n"));

/** mailto: con destinatario, asunto y cuerpo (saltos de línea %0D%0A). null si el mail no sirve. */
export function linkMail(email: string | null | undefined, mail: { asunto: string; cuerpo: string }): string | null {
  if (!emailValido(email)) return null;
  const [local, dominio] = email.split("@");
  return `mailto:${encodeURIComponent(local)}@${encodeURIComponent(dominio)}?subject=${codificar(mail.asunto)}&body=${codificar(mail.cuerpo)}`;
}

/** Para la compu sin app de mail: se copia y se pega en Gmail, Outlook… */
export const textoParaCopiar = (email: string, mail: { asunto: string; cuerpo: string }) => `Para: ${email}\nAsunto: ${mail.asunto}\n\n${mail.cuerpo}`;

/**
 * Link de WhatsApp al cliente. Sin número, o con uno que no sirve, se abre WhatsApp para elegir el
 * contacto (wa.me/?text=); `estado` dice cuál fue para avisarlo en pantalla.
 */
export function linkWhatsAppCliente(whatsapp: string | null | undefined, texto: string): { href: string; conDestinatario: boolean; estado: "ok" | "sin_numero" | "invalido" } {
  const cargado = (whatsapp ?? "").trim();
  const numero = cargado ? normalizarWhatsApp(cargado) : null;
  if (numero) return { href: linkWhatsAppA(numero, texto), conDestinatario: true, estado: "ok" };
  return { href: `https://wa.me/?text=${encodeURIComponent(texto)}`, conDestinatario: false, estado: cargado ? "invalido" : "sin_numero" };
}

/** «Cargar WhatsApp o mail» desde la constancia: lo que se guarda (normalizado) o el error para mostrar. */
export function validarContacto(d: { whatsapp: string; email: string }): { whatsapp: string | null; email: string | null } | { error: string } {
  const w = d.whatsapp.trim();
  const e = d.email.trim().toLowerCase();
  if (!w && !e) return { error: "Cargá un WhatsApp o un mail." };
  const numero = w ? normalizarWhatsApp(w) : null;
  if (w && !numero) return { error: "Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234." };
  if (e && !emailValido(e)) return { error: "Revisá el mail: tiene que ser como nombre@empresa.com." };
  return { whatsapp: numero, email: e || null };
}

/** El último envío de cada canal, el más nuevo primero (un renglón por canal en el detalle). */
export function ultimosPorCanal(envios: EnvioConstancia[]): EnvioConstancia[] {
  const ultimo = new Map<CanalEnvio, EnvioConstancia>();
  for (const e of envios) {
    const antes = ultimo.get(e.canal);
    if (!antes || Date.parse(e.enviado_en) > Date.parse(antes.enviado_en)) ultimo.set(e.canal, e);
  }
  return [...ultimo.values()].sort((a, b) => Date.parse(b.enviado_en) - Date.parse(a.enviado_en));
}

const diaHora = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const NOMBRE_CANAL: Record<CanalEnvio, string> = { whatsapp: "WhatsApp", mail: "mail" };

/** «Mandada por WhatsApp · 22/12 14:05 · Rodrigo» (sin «· nombre» si no se sabe quién). */
export function textoEnvio(e: EnvioConstancia): string {
  const p = Object.fromEntries(diaHora.formatToParts(new Date(e.enviado_en)).map((x) => [x.type, x.value]));
  const cuando = `${p.day}/${p.month} ${p.hour}:${p.minute}`;
  return [`Mandada por ${NOMBRE_CANAL[e.canal]}`, cuando, e.nombre?.trim() || null].filter(Boolean).join(" · ");
}

export type ViajeSinMandar = { viaje_id: string; numero: number; constancias: number };
export type SinMandar = { total: number; viajes: ViajeSinMandar[] };

/** A dónde lleva el aviso de Inicio: todas de un viaje → sus constancias; si no, Viajes filtrado. */
export const destinoSinMandar = (s: SinMandar) => (s.viajes.length === 1 ? `/viajes/${s.viajes[0].viaje_id}#constancias` : "/viajes?falta=constancia");

/** «1 constancia sin mandar» / «3 constancias sin mandar». */
export const textoSinMandar = (n: number) => `${n} ${n === 1 ? "constancia" : "constancias"} sin mandar`;

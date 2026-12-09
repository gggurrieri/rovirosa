import { celularNuevo } from "./cliente-nuevo";

/**
 * «Creá un cliente Tiberio con celular 1164552139»: el asistente NO guarda; arma el link a
 * «Nuevo cliente» con los datos para que la persona revise y toque «Guardar».
 */

/** El pedido, sobre el texto normalizado (sin tildes ni signos): un verbo de alta poco antes de "cliente". */
const PEDIDO = /\b(crea|crear|creame|agrega|agregar|agregame|carga|cargar|cargame|anota|anotar|anotame|suma|sumar|sumame|alta|nuevo|nueva)\b(\s+\S+){0,3}\s+cliente\b|\bcliente nuev[oa]\b/;

export const esPedidoCliente = (normalizado: string) => PEDIDO.test(normalizado);

/** Donde termina el nombre: «con/y/su número, celular, WhatsApp…», una coma o el número. */
const FIN_NOMBRE =
  /\s*(?:[,;]|(?:^|\s)(?:y\s+)?(?:con|su)\s|(?:^|\s)(?:y\s+)?(?:(?:el|al|su)\s+)?(?:n[uú]mero|nro|celu(?:lar)?|cel|whats\s?app|wsp|wpp|tel[eé]fono|tel)\b|(?:^|\s)\+?\d)/i;
const ANTES_NOMBRE =
  /^\s*(?:nuev[oa]\b)?\s*[,:]?\s*(?:(?:que\s+se\s+llam[ae]|llamad[oa]|de\s+nombre|con\s+(?:el\s+)?nombre(?:\s+de)?|a\s+nombre\s+de)\b)?\s*/i;

/** Si todo vino en minúscula ("tiberio"), se pone en mayúscula cada palabra; si no, se respeta. */
function capitalizar(nombre: string) {
  if (nombre !== nombre.toLowerCase()) return nombre;
  return nombre.replace(/(^|\s)(\p{L})/gu, (_, e: string, l: string) => e + l.toUpperCase());
}

export type PedidoCliente = {
  nombre: string;
  /** Lo que escribió como número (vacío si no puso). */
  numeroEscrito: string;
  celular: ReturnType<typeof celularNuevo> | null;
};

export function interpretarPedidoCliente(pregunta: string): PedidoCliente {
  const texto = pregunta.replace(/\s+/g, " ").trim();
  const i = texto.search(/\bclientes?\b/i);
  const resto = i === -1 ? "" : texto.slice(i).replace(/^clientes?/i, "").replace(ANTES_NOMBRE, "");
  const fin = resto.search(FIN_NOMBRE);
  let nombre = fin === -1 ? resto : resto.slice(0, fin);
  // «Agregá a Tiberio como cliente…»: el nombre viene antes.
  if (!nombre.trim()) nombre = /\b(?:a|al)\s+(.+?)\s+como\s+(?:nuevo\s+)?cliente\b/i.exec(texto)?.[1] ?? "";
  nombre = capitalizar(nombre.replace(/^["«“']+|["»”'?!]+$/g, "").replace(/(?<!(?:^|[\s.])\p{Lu})\.$/u, "").trim()).slice(0, 120);
  const numero = /\+?\d[\d\s\-().]{4,}\d/.exec(fin === -1 ? "" : resto.slice(fin))?.[0].trim() ?? "";
  return { nombre, numeroEscrito: numero, celular: numero ? celularNuevo(numero) : null };
}

export function enlaceNuevoCliente(nombre: string, whatsapp?: string) {
  const p = new URLSearchParams({ ...(nombre ? { nombre } : {}), ...(whatsapp ? { whatsapp } : {}), desde: "asistente" });
  return `/clientes/nuevo?${p}`;
}

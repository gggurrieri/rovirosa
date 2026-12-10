import { normalizarNombre } from "./recordatorio";

/**
 * Celular para un cliente NUEVO. Más estricto que `normalizarWhatsApp` (que acepta lo ya cargado):
 * un número sin característica o con el 15 adelante se guardaría mal y el recordatorio no llegaría,
 * así que se pide completo. Los números de otros países van con "+" (clientes de países limítrofes).
 */
export type Celular = { numero: string; vista: string } | { error: "sinCaracteristica" | "invalido" };

export const MENSAJE_CELULAR: Record<"sinCaracteristica" | "invalido", string> = {
  sinCaracteristica: "Falta la característica: escribí el número completo, por ejemplo 11 6455-2139 (sin el 15).",
  invalido: "Revisá el WhatsApp: escribilo con característica, por ejemplo 11 5555-1234.",
};

/** 10 dígitos argentinos (característica + número, sin 0 ni 15) a partir de lo que se escribió. */
function nacional(n: string): string | "sinCaracteristica" | null {
  let d = n.replace(/^0/, "");
  // 0 11 15 6455-2139 → característica + 15 + número: se saca el 15.
  if (d.length === 12) {
    for (const largo of [2, 3, 4]) {
      if (d.slice(largo, largo + 2) === "15") {
        const sin = d.slice(0, largo) + d.slice(largo + 2);
        if (largo !== 2 || sin.startsWith("11")) return valida(sin);
      }
    }
    return null;
  }
  if (d.length === 11 && d.startsWith("9")) d = d.slice(1); // 9 11 6455-2139
  if (d.length === 8 || (d.length === 10 && d.startsWith("15"))) return "sinCaracteristica";
  return valida(d);
}

/** Las características argentinas empiezan con 11, 2 o 3. */
const valida = (d: string) => (d.length === 10 && /^(11|2|3)/.test(d) ? d : null);

function vistaNacional(d: string): string {
  if (d.startsWith("11")) return `11 ${d.slice(2, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6)}`;
}

export function celularNuevo(texto: string): Celular {
  const limpio = texto.trim();
  const digitos = limpio.replace(/\D/g, "");
  const internacional = limpio.startsWith("+") || digitos.startsWith("00");
  const n = digitos.replace(/^00/, "");
  if (!n) return { error: "invalido" };
  if (internacional || (n.startsWith("54") && n.length >= 12)) {
    if (n.startsWith("54")) {
      const d = nacional(n.slice(2).replace(/^9/, ""));
      if (d === "sinCaracteristica") return { error: d };
      return d ? { numero: `549${d}`, vista: vistaNacional(d) } : { error: "invalido" };
    }
    if (!internacional) return { error: "invalido" };
    return n.length >= 8 && n.length <= 15 ? { numero: n, vista: `+${n}` } : { error: "invalido" };
  }
  const d = nacional(n);
  if (d === "sinCaracteristica") return { error: d };
  return d ? { numero: `549${d}`, vista: vistaNacional(d) } : { error: "invalido" };
}

/** El cliente ya cargado con el mismo nombre (sin tildes, mayúsculas ni aclaraciones), si hay. */
export function mismoNombre<T extends { nombre: string }>(nombre: string, clientes: T[]): T | undefined {
  const clave = normalizarNombre(nombre);
  return clave ? clientes.find((c) => normalizarNombre(c.nombre) === clave) : undefined;
}

/** WhatsApp guardado (549…) para mostrar: «11 6455-2139»; de otro país, «+598…». Si no se entiende, tal cual. */
export function mostrarWhatsApp(guardado: string | null | undefined): string {
  const t = (guardado ?? "").trim();
  if (!t) return "";
  const d = t.replace(/\D/g, "");
  if (/^549\d{10}$/.test(d)) return vistaNacional(d.slice(3));
  if (/^54\d{10}$/.test(d)) return vistaNacional(d.slice(2));
  const c = celularNuevo(t);
  if (!("error" in c)) return c.vista;
  return d.length >= 8 && !d.startsWith("54") ? `+${d}` : t;
}

/** El cliente que ya tiene ese WhatsApp (comparado en formato internacional), si hay. */
export function mismoWhatsApp<T extends { whatsapp?: string | null }>(numero: string | null, clientes: T[]): T | undefined {
  if (!numero) return undefined;
  const digitos = (x: string) => x.replace(/\D/g, "");
  return clientes.find((c) => {
    if (!c.whatsapp) return false;
    const guardado = celularNuevo(c.whatsapp);
    return ("error" in guardado ? digitos(c.whatsapp) : guardado.numero) === numero;
  });
}

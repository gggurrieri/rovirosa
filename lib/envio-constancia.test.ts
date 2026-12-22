import { describe, expect, it } from "vitest";
import { destinoSinMandar, emailValido, linkMail, linkWhatsAppCliente, textoEnvio, textoParaCopiar, textoSinMandar, ultimosPorCanal, cambiosContacto, venceAlMandar } from "./envio-constancia";

describe("emailValido (la misma regla que el CHECK de clientes.email y la ficha)", () => {
  it("acepta mails comunes, con + y apóstrofo, y dominios .com.ar", () => {
    for (const m of ["nombre@empresa.com", "o'neil+trakroad@empresa.com.ar", "VENTAS@Norte-Ficticia.com", "a.b_c-d@sub.dominio.org", "a.b-c@sub-dominio.empresa.com.ar"]) expect(emailValido(m), m).toBe(true);
  });
  it("rechaza lo que armaría un mailto: peligroso o no es un mail", () => {
    for (const m of ["x@y.com?bcc=otro@z.com", "x@y.com&cc=z@w.com", "a b@c.com", "sin-arroba", "a@b", "a@b.c", "a@@b.com", "a@b.com\n", "<a@b.com>", "a@b.com,c@d.com", "a#b@c.com", `${"a".repeat(250)}@b.com`, ""])
      expect(emailValido(m), m).toBe(false);
  });
  it("sin punto al principio o al final de lo de antes de la @, ni dos seguidos; etiquetas sin guion en los bordes", () => {
    for (const m of [".a@b.com", "a.@b.com", "a..b@c.com", "a@-b.com", "a@b-.com", "a@b..com", "a@.b.com"]) expect(emailValido(m), m).toBe(false);
  });
});

describe("linkMail", () => {
  const mail = { asunto: "Constancia de entrega N° 41 · Rovirosa & Cía", cuerpo: "Hola Juan,\n\nTe escribo.\nhttps://trakroad.com.ar/constancia/abc?x=1" };

  it("arma el mailto: con destinatario, asunto y cuerpo codificados y saltos %0D%0A", () => {
    const l = linkMail("compras+envios@norte.com", mail);
    expect(l).toBe(
      "mailto:compras%2Benvios@norte.com?subject=Constancia%20de%20entrega%20N%C2%B0%2041%20%C2%B7%20Rovirosa%20%26%20C%C3%ADa&body=Hola%20Juan%2C%0D%0A%0D%0ATe%20escribo.%0D%0Ahttps%3A%2F%2Ftrakroad.com.ar%2Fconstancia%2Fabc%3Fx%3D1",
    );
    expect(l).not.toMatch(/[\n\r ]/);
    // Un solo ? (el del mailto): nada del asunto o el cuerpo agrega parámetros
    expect(l?.split("?").length).toBe(2);
    expect(l?.match(/&/g)?.length).toBe(1);
  });

  it("con un mail inválido no hay link (no hay botón de mail)", () => {
    expect(linkMail("x@y.com?bcc=otro@z.com", mail)).toBeNull();
    expect(linkMail("", mail)).toBeNull();
    expect(linkMail(null, mail)).toBeNull();
  });

  it("los saltos de línea que ya vienen con \\r\\n no se duplican", () => {
    expect(linkMail("a@b.com", { asunto: "A", cuerpo: "uno\r\ndos" })).toBe("mailto:a@b.com?subject=A&body=uno%0D%0Ados");
  });
});

describe("textoParaCopiar", () => {
  it("destinatario, asunto y cuerpo para pegar en Gmail u Outlook", () => {
    expect(textoParaCopiar("a@b.com", { asunto: "Asunto", cuerpo: "Hola\nchau" })).toBe("Para: a@b.com\nAsunto: Asunto\n\nHola\nchau");
  });
});

describe("linkWhatsAppCliente", () => {
  it("con número válido va directo al cliente", () => {
    expect(linkWhatsAppCliente("11 5555-1234", "Hola & chau")).toEqual({ href: "https://wa.me/5491155551234?text=Hola%20%26%20chau", conDestinatario: true, estado: "ok" });
  });
  it("sin número abre WhatsApp para elegir el contacto", () => {
    expect(linkWhatsAppCliente(null, "Hola")).toEqual({ href: "https://wa.me/?text=Hola", conDestinatario: false, estado: "sin_numero" });
    expect(linkWhatsAppCliente("  ", "Hola").estado).toBe("sin_numero");
  });
  it("con un número que no sirve, también elige el contacto y avisa", () => {
    expect(linkWhatsAppCliente("123", "Hola")).toEqual({ href: "https://wa.me/?text=Hola", conDestinatario: false, estado: "invalido" });
  });
});

describe("cambiosContacto", () => {
  const vacio = { whatsappAntes: null, emailAntes: null };
  it("pide al menos uno", () => {
    expect(cambiosContacto({ whatsapp: " ", email: "", ...vacio })).toEqual({ error: "Cargá un WhatsApp o un mail." });
  });
  it("WhatsApp con característica; se manda normalizado", () => {
    expect(cambiosContacto({ whatsapp: "5555", email: "", ...vacio })).toEqual({ error: "Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234." });
    expect(cambiosContacto({ whatsapp: "11 5555 1234", email: "", ...vacio })).toEqual({ cambios: { whatsapp: "5491155551234" }, whatsapp: "5491155551234", email: null });
  });
  it("mail como nombre@empresa.com; se manda en minúsculas", () => {
    expect(cambiosContacto({ whatsapp: "", email: "x@y.com?bcc=z@w.com", ...vacio })).toEqual({ error: "Revisá el mail: tiene que ser como nombre@empresa.com." });
    expect(cambiosContacto({ whatsapp: "", email: "  Ventas@Norte.COM ", ...vacio })).toEqual({ cambios: { email: "ventas@norte.com" }, whatsapp: null, email: "ventas@norte.com" });
  });
  it("solo va lo que se tocó (comparado con lo cargado tal cual)", () => {
    const antes = { whatsappAntes: "11 5555-0000", emailAntes: "a@b.com" };
    expect(cambiosContacto({ whatsapp: "11 5555-0000", email: "c@d.com", ...antes })).toEqual({ cambios: { email: "c@d.com" }, whatsapp: "11 5555-0000", email: "c@d.com" });
    expect(cambiosContacto({ whatsapp: "11 5555-0000", email: "a@b.com", ...antes })).toEqual({ cambios: {}, whatsapp: "11 5555-0000", email: "a@b.com" });
    // Un WhatsApp viejo que no sirve, sin tocar, no frena guardar el mail
    expect(cambiosContacto({ whatsapp: "123", email: "c@d.com", whatsappAntes: "123", emailAntes: null })).toMatchObject({ cambios: { email: "c@d.com" } });
  });
  it("vaciar un campo cargado lo borra (\"\")", () => {
    expect(cambiosContacto({ whatsapp: "11 5555 1234", email: "", whatsappAntes: "11 5555 1234", emailAntes: "a@b.com" })).toEqual({ cambios: { email: "" }, whatsapp: "11 5555 1234", email: null });
    expect(cambiosContacto({ whatsapp: "", email: "", whatsappAntes: null, emailAntes: "a@b.com" })).toEqual({ error: "Cargá un WhatsApp o un mail." });
  });
  it("un mail viejo mal cargado que no se tocó: hay que corregirlo o borrarlo", () => {
    const antes = { whatsappAntes: null, emailAntes: "viejo mal@cargado" };
    expect(cambiosContacto({ whatsapp: "11 5555 1234", email: "viejo mal@cargado", ...antes })).toEqual({ error: "El mail cargado no es válido: corregilo o borralo." });
    expect(cambiosContacto({ whatsapp: "11 5555 1234", email: "", ...antes })).toEqual({ cambios: { whatsapp: "5491155551234", email: "" }, whatsapp: "5491155551234", email: null });
  });
});

describe("venceAlMandar (la misma cuenta que la base)", () => {
  it("90 días desde hoy", () => {
    expect(venceAlMandar("2027-01-10", "2026-12-20", "2026-12-22")).toBe("2027-03-22");
  });
  it("no más de 180 días desde la entrega", () => {
    expect(venceAlMandar("2026-12-27", "2026-07-25", "2026-12-22")).toBe("2027-01-21");
  });
  it("nunca menos de lo que ya tenía", () => {
    expect(venceAlMandar("2027-06-01", "2026-07-25", "2026-12-22")).toBe("2027-06-01");
  });
});

describe("estado de los envíos", () => {
  const envios = [
    { canal: "whatsapp" as const, enviado_en: "2026-12-22T17:05:00Z", nombre: "Rodrigo" },
    { canal: "whatsapp" as const, enviado_en: "2026-12-21T12:00:00Z", nombre: "Admin" },
    { canal: "mail" as const, enviado_en: "2026-12-22T13:30:00Z", nombre: null },
  ];

  it("un renglón por canal, el último de cada uno, el más nuevo primero", () => {
    expect(ultimosPorCanal(envios).map((e) => `${e.canal} ${e.enviado_en}`)).toEqual(["whatsapp 2026-12-22T17:05:00Z", "mail 2026-12-22T13:30:00Z"]);
    expect(ultimosPorCanal([])).toEqual([]);
  });

  it("«Mandada por WhatsApp · 22/12 14:05 · Rodrigo» en hora argentina; sin nombre, sin «· nombre»", () => {
    expect(textoEnvio(envios[0])).toBe("Mandada por WhatsApp · 22/12 14:05 · Rodrigo");
    expect(textoEnvio(envios[2])).toBe("Mandada por mail · 22/12 10:30");
  });
});

describe("aviso de constancias sin mandar", () => {
  const v = (id: string) => ({ viaje_id: id, numero: 12, constancias: 1 });
  it("todas del mismo viaje: lleva a sus constancias; varios viajes: a Viajes filtrado", () => {
    expect(destinoSinMandar({ total: 2, viajes: [{ ...v("abc"), constancias: 2 }] })).toBe("/viajes/abc#constancias");
    expect(destinoSinMandar({ total: 2, viajes: [v("abc"), v("def")] })).toBe("/viajes?falta=constancia");
  });
  it("singular y plural", () => {
    expect(textoSinMandar(1)).toBe("1 constancia sin mandar");
    expect(textoSinMandar(3)).toBe("3 constancias sin mandar");
  });
});

import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { armarZip, crc32 } from "./zip";

/** Lee el ZIP como lo haría cualquier descompresor: directorio central → cada archivo. */
function leerZip(zip: Uint8Array) {
  const b = Buffer.from(zip);
  const fin = b.length - 22;
  expect(b.readUInt32LE(fin)).toBe(0x06054b50);
  const cantidad = b.readUInt16LE(fin + 10);
  let p = b.readUInt32LE(fin + 16);
  const archivos: Record<string, string> = {};
  for (let i = 0; i < cantidad; i++) {
    expect(b.readUInt32LE(p)).toBe(0x02014b50);
    const crc = b.readUInt32LE(p + 16);
    const tamano = b.readUInt32LE(p + 20);
    const largoNombre = b.readUInt16LE(p + 28);
    const local = b.readUInt32LE(p + 42);
    const nombre = b.toString("ascii", p + 46, p + 46 + largoNombre);
    expect(b.readUInt32LE(local)).toBe(0x04034b50);
    const inicio = local + 30 + b.readUInt16LE(local + 26);
    const datos = inflateRawSync(b.subarray(inicio, inicio + tamano));
    expect(crc32(datos)).toBe(crc);
    archivos[nombre] = datos.toString("utf8");
    p += 46 + largoNombre;
  }
  return archivos;
}

describe("zip", () => {
  it("crc32 conocido", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
  it("arma un ZIP que se descomprime igual, con acentos y emojis adentro", () => {
    const zip = armarZip([
      { nombre: "LEEME.txt", contenido: "Hola" },
      { nombre: "viajes.csv", contenido: "﻿Número;Origen\r\n1;José C. Paz 🚚" },
    ]);
    expect(leerZip(zip)).toEqual({ "LEEME.txt": "Hola", "viajes.csv": "﻿Número;Origen\r\n1;José C. Paz 🚚" });
  });
  it("rechaza nombres raros (rutas, acentos)", () => {
    expect(() => armarZip([{ nombre: "../x.csv", contenido: "" }])).toThrow();
    expect(() => armarZip([{ nombre: "vehículos.csv", contenido: "" }])).toThrow();
  });
});

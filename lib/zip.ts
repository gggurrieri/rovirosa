// ZIP mínimo (sin dependencias): cada archivo comprimido con deflate de Node.
// Alcanza para la exportación de datos: pocos archivos, todo en memoria.

import { deflateRawSync } from "node:zlib";

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Fecha y hora en el formato de MS-DOS que usa ZIP (hora local que se le pasa). */
function fechaDOS(d: { anio: number; mes: number; dia: number; hora: number; minuto: number; segundo: number }) {
  const hora = (d.hora << 11) | (d.minuto << 5) | Math.floor(d.segundo / 2);
  const fecha = ((d.anio - 1980) << 9) | (d.mes << 5) | d.dia;
  return { hora, fecha };
}

export type ArchivoZip = { nombre: string; contenido: string | Uint8Array };

/**
 * Arma el ZIP. Los nombres tienen que ser simples (letras, números, guiones, puntos):
 * así abren igual en Windows, Mac y el celular.
 */
export function armarZip(
  archivos: ArchivoZip[],
  momento = { anio: 2026, mes: 1, dia: 1, hora: 0, minuto: 0, segundo: 0 },
): Uint8Array {
  const { hora, fecha } = fechaDOS(momento);
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;

  for (const a of archivos) {
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(a.nombre)) throw new Error(`Nombre de archivo inválido en el ZIP: ${a.nombre}`);
    const nombre = Buffer.from(a.nombre, "ascii");
    const datos = typeof a.contenido === "string" ? Buffer.from(a.contenido, "utf8") : Buffer.from(a.contenido);
    const comprimido = deflateRawSync(datos, { level: 9 });
    const crc = crc32(datos);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(0, 6); // sin banderas
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(fecha, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // hecho con
    central.writeUInt16LE(20, 6); // versión necesaria
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(hora, 12);
    central.writeUInt16LE(fecha, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);

    desplazamiento += local.length + nombre.length + comprimido.length;
  }

  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return new Uint8Array(Buffer.concat([...locales, directorio, fin]));
}

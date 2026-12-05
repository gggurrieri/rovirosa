// Solo en el navegador: achicar la foto, guardarla en el celular mientras no hay señal y pedir la
// ubicación. Sin servicios pagos.

import { medidaReducida, type Ubicacion } from "./fotos";

/** Achica la foto de la cámara a JPEG (lado largo 1280 px, calidad 0,7 ≈ 100-250 KB). */
export async function achicarFoto(archivo: Blob, calidad = 0.7): Promise<Blob> {
  const imagen = await createImageBitmap(archivo).catch(() => null);
  if (!imagen) throw new Error("No se pudo leer la foto");
  const { ancho, alto } = medidaReducida(imagen.width, imagen.height);
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext("2d")?.drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", calidad));
  if (!blob) throw new Error("No se pudo achicar la foto");
  // Si igual quedó grande (una foto muy detallada), una pasada más con menos calidad
  return blob.size > 800_000 && calidad > 0.4 ? achicarFoto(blob, calidad - 0.2) : blob;
}

/**
 * Ubicación del celular en este momento. null si no dio permiso, no hay GPS o tarda más de
 * 10 segundos: la entrega o el retiro se guardan igual, "sin ubicación".
 */
export function pedirUbicacion(espera = 10_000): Promise<Ubicacion | null> {
  return new Promise((ok) => {
    if (!("geolocation" in navigator)) return ok(null);
    const corte = setTimeout(() => ok(null), espera + 500);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(corte);
        ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy });
      },
      () => {
        clearTimeout(corte);
        ok(null);
      },
      { enableHighAccuracy: true, timeout: espera, maximumAge: 60_000 },
    );
  });
}

// ---------------------------------------------------------------------------
// Cola de fotos sin mandar (IndexedDB): si se corta la señal, la foto queda en el celular y se
// vuelve a mandar sola. Cada foto tiene su id: mandarla dos veces no la duplica.
// ---------------------------------------------------------------------------
export type FotoEnCola = { id: string; link: string; item: string; momento: string; angulo: string; nota: string; archivo: Blob; creada: number };

const BASE = "trakroad-fotos";
const TABLA = "cola";

function abrir(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    try {
      const pedido = indexedDB.open(BASE, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABLA, { keyPath: "id" });
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => ok(null);
    } catch {
      ok(null); // navegación privada o sin IndexedDB: la foto queda solo en memoria
    }
  });
}

async function operar<T>(modo: IDBTransactionMode, fn: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await abrir();
  if (!db) return null;
  return new Promise((ok) => {
    try {
      const pedido = fn(db.transaction(TABLA, modo).objectStore(TABLA));
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

export const guardarEnCola = (f: FotoEnCola) => operar("readwrite", (t) => t.put(f));
export const sacarDeCola = (id: string) => operar("readwrite", (t) => t.delete(id));
/** Las fotos pendientes de este link (las de otros links no se tocan). */
export async function fotosEnCola(link: string): Promise<FotoEnCola[]> {
  const todas = ((await operar("readonly", (t) => t.getAll())) as FotoEnCola[] | null) ?? [];
  return todas.filter((f) => f.link === link).sort((a, b) => a.creada - b.creada);
}

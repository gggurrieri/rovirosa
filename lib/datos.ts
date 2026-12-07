// Consultas a Supabase. Nunca se filtra por empresa acá: RLS devuelve
// solo las filas de la empresa del usuario logueado.

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, unauthorized } from "next/navigation";
import { minutosBloqueo, segundosDesdeAutenticacion } from "./bloqueo";
import { hoyEnArgentina } from "./formato";
import { crearClienteServidor, sePuedenGuardarCookies } from "./supabase/server";
import { estadoSesionCookies } from "./supabase/sesion-cookies";
import { type ItemSaldo, ventanaProximosDias } from "./tablero";

export type Rol = "dueno" | "administrativo" | "chofer";

export type Perfil = {
  nombre: string;
  rol: Rol;
  empresa: string;
  /** Solo para armar rutas de Storage; los datos los filtra RLS, nunca este id. */
  empresa_id: string;
  /** Minutos sin uso antes de volver a pedir Face ID (0 = nunca), según el rol. */
  bloqueo_minutos: number;
};

import type { EstadoViaje } from "./viajes";
export type { EstadoViaje };

export type Viaje = {
  id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: EstadoViaje;
  unidad: string | null;
};

export function fallo(que: string, error: { message: string }): never {
  throw new Error(`No se pudo leer ${que}: ${error.message}`);
}

export function aCentavos(valor: unknown): number {
  const numero = typeof valor === "string" ? Number(valor) : valor;
  if (typeof numero !== "number" || !Number.isSafeInteger(numero)) {
    throw new Error(`Monto inválido en la base: ${String(valor)}`);
  }
  return numero;
}

type EmpresaDelPerfil = { nombre: string; bloqueo_minutos_dueno: number; bloqueo_minutos_administrativo: number };
const empresaDe = (e: unknown) => e as EmpresaDelPerfil | null;

export type Acceso = "activo" | "desactivado" | "sin_invitacion" | "sin_confirmar";

/**
 * Usuario logueado y su perfil. Sin sesión, manda a /login. Sin perfil, intenta
 * tomar una invitación pendiente para su email (primer ingreso de un invitado);
 * si no hay, perfil = null y "acceso" dice por qué.
 */
/**
 * El "sub" (id de usuario) de un token, SIN verificar la firma: solo para adelantar una consulta
 * cuyo resultado se descarta si no coincide con el id verificado por getClaims().
 * NUNCA usarlo para decidir permisos ni para elegir qué datos mostrar.
 */
export function subSinVerificar(token: string | undefined): string | undefined {
  try {
    const sub = JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString("utf8")).sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/.test(sub) ? sub : undefined;
  } catch {
    return undefined;
  }
}

type ClienteServidor = Awaited<ReturnType<typeof crearClienteServidor>>;

async function leerFilaPerfil(supabase: ClienteServidor, userId: string, soloActivo = false, tolerante = false) {
  const consulta = supabase.from("perfiles").select("nombre, rol, empresa_id, empresas(nombre, bloqueo_minutos_dueno, bloqueo_minutos_administrativo)").eq("user_id", userId);
  const { data: fila, error } = await (soloActivo ? consulta.eq("activo", true) : consulta).maybeSingle();
  if (error && tolerante) return undefined; // la lectura adelantada no rompe: se vuelve a leer después de verificar
  if (error) fallo("tu perfil", error);
  return fila;
}

/** Minutos de bloqueo por inactividad de un usuario (según su rol y su empresa), o null sin perfil. */
export async function minutosDeBloqueoDe(supabase: ClienteServidor, userId: string): Promise<number | null> {
  const fila = await leerFilaPerfil(supabase, userId, true, true);
  if (!fila) return null;
  const e = empresaDe(fila.empresas);
  return minutosBloqueo(fila.rol, { dueno: Number(e?.bloqueo_minutos_dueno ?? 5), administrativo: Number(e?.bloqueo_minutos_administrativo ?? 30) });
}

export const obtenerSesion = cache(async () => {
  // Pase vencido al armar una pantalla: no se puede renovar desde acá ("Renovando…" lo hace el
  // celular). Sin esto, la pantalla mandaría al login a alguien que sigue con sesión.
  const almacen = await cookies();
  if (estadoSesionCookies(almacen.getAll(), Math.floor(Date.now() / 1000)) === "vencida" && !sePuedenGuardarCookies()) unauthorized();
  const supabase = await crearClienteServidor();
  // Velocidad: la verificación de la sesión y la lectura del perfil salen juntas (la base está
  // lejos del servidor y cada pedido es una ida y vuelta). Para pedir el perfil se usa el id de la
  // cookie *sin verificar*; si no coincide con el verificado, ese perfil se descarta. Igual RLS solo
  // devuelve filas a un token válido.
  const { data: guardada } = await supabase.auth.getSession();
  const idSinVerificar = subSinVerificar(guardada.session?.access_token);
  const [{ data }, adelantado] = await Promise.all([
    supabase.auth.getClaims(),
    idSinVerificar ? leerFilaPerfil(supabase, idSinVerificar, false, true) : Promise.resolve(undefined),
  ]);
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  const email = (data?.claims?.email as string | undefined) ?? "";

  // La segunda lectura agrega un filtro a propósito: Next.js reutiliza el resultado de
  // una consulta idéntica dentro de la misma carga de página, y después de aceptar la
  // invitación hay que leer el perfil recién creado, no el "sin perfil" de antes.
  const leerPerfil = async (otraVez = false): Promise<Perfil | null> => {
    const fila = !otraVez && idSinVerificar === userId && adelantado !== undefined ? adelantado : await leerFilaPerfil(supabase, userId, otraVez);
    return fila
      ? {
          nombre: fila.nombre,
          rol: fila.rol,
          empresa: empresaDe(fila.empresas)?.nombre ?? "",
          empresa_id: fila.empresa_id,
          bloqueo_minutos: minutosBloqueo(fila.rol, {
            dueno: Number(empresaDe(fila.empresas)?.bloqueo_minutos_dueno ?? 5),
            administrativo: Number(empresaDe(fila.empresas)?.bloqueo_minutos_administrativo ?? 30),
          }),
        }
      : null;
  };

  let perfil = await leerPerfil();
  let acceso: Acceso = "activo";
  if (!perfil) {
    const { data: estado, error } = await supabase.rpc("aceptar_invitacion");
    if (error) fallo("tu invitación", error);
    if (estado === "aceptada") perfil = await leerPerfil(true);
    else acceso = estado === "desactivado" || estado === "sin_confirmar" ? estado : "sin_invitacion";
  }

  // Hace cuánto se identificó (contraseña o llave): para pedir la contraseña antes de agregar una llave.
  const ahoraSeg = Math.floor(Date.now() / 1000);
  const autenticadoHace = segundosDesdeAutenticacion(data?.claims, ahoraSeg);
  // Instante (en segundos) de la última identificación: la pantalla lo vuelve a mirar al tocar
  const autenticadoEn = autenticadoHace === null ? null : ahoraSeg - autenticadoHace;
  return { userId, email, perfil, acceso, autenticadoHace, autenticadoEn };
});

/** Solo dueño y administrativo ven viajes y cobros en la fase 1 (igual que RLS). */
export function puedeVerOperacion(perfil: Perfil | null): perfil is Perfil {
  return perfil?.rol === "dueno" || perfil?.rol === "administrativo";
}

export async function obtenerItemsSaldo(): Promise<ItemSaldo[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_items_saldo")
    .select("viaje_id, moneda, saldo_centavos, estado_cobro, vencido");
  if (error) fallo("los saldos", error);
  // bigint puede llegar como texto según la configuración de la API:
  // se convierte a número entero antes de sumar (si no, "0" + "100" = "0100").
  return (data ?? []).map((fila) => ({
    viaje_id: fila.viaje_id,
    moneda: fila.moneda,
    saldo_centavos: aCentavos(fila.saldo_centavos),
    estado_cobro: fila.estado_cobro,
    vencido: fila.vencido === true,
  }));
}

export async function contarViajesProximos(dias = 7): Promise<number> {
  const supabase = await crearClienteServidor();
  const { desde, hasta } = ventanaProximosDias(hoyEnArgentina(), dias);
  const { count, error } = await supabase
    .from("viajes")
    .select("id", { count: "exact", head: true })
    .gte("fecha_salida", desde)
    .lte("fecha_salida", hasta)
    .neq("estado", "cancelado");
  if (error) fallo("los próximos viajes", error);
  return count ?? 0;
}

export async function obtenerViajes(): Promise<Viaje[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("viajes")
    .select("id, numero, fecha_salida, origen, destino, estado, unidades(nombre)")
    .order("fecha_salida", { ascending: false })
    .order("numero", { ascending: false });
  if (error) fallo("los viajes", error);

  return (data ?? []).map((v) => ({
    id: v.id,
    numero: Number(v.numero),
    fecha_salida: v.fecha_salida,
    origen: v.origen,
    destino: v.destino,
    estado: v.estado,
    unidad: (v.unidades as unknown as { nombre: string } | null)?.nombre ?? null,
  }));
}

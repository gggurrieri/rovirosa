// Adopción: la primera vez en el día que alguien usa la app se anota (registrar_acceso).
// Lo llaman las rutas que la pantalla toca al abrirse y mientras se usa (/desbloquear/armar y
// /desbloquear/latido). La cookie evita repetirlo; lleva el usuario, por si otro entra en el
// mismo navegador.
import "server-only";
import { cookies } from "next/headers";
import { hoyEnArgentina } from "@/lib/formato";
import { crearClienteServidor } from "@/lib/supabase/server";

const COOKIE_USO = "tracker_uso";

export async function anotarUsoDelDia(uid: string, https: boolean) {
  const almacen = await cookies();
  const marca = `${hoyEnArgentina()}:${uid}`;
  if (almacen.get(COOKIE_USO)?.value === marca) return;
  const { error } = await (await crearClienteServidor()).rpc("registrar_acceso");
  if (!error) almacen.set(COOKIE_USO, marca, { httpOnly: true, sameSite: "lax", secure: https, maxAge: 60 * 60 * 36, path: "/" });
}

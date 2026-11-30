// Escribir la cookie del bloqueo (solo del lado del servidor: rutas y acciones).
import type { NextResponse } from "next/server";
import { armarCookieBloqueo, COOKIE_BLOQUEO, type CookieBloqueo } from "./bloqueo";

export const opcionesCookieBloqueo = (https: boolean) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: https,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
});

export function guardarCookieBloqueo(respuesta: NextResponse, c: CookieBloqueo, https: boolean) {
  respuesta.cookies.set(COOKIE_BLOQUEO, armarCookieBloqueo(c), opcionesCookieBloqueo(https));
}

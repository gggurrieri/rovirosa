"use client";

import { useEffect } from "react";
import { Girando } from "./Girando";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

const CLAVE = "trakroad_renovando";

/**
 * El pase de Supabase venció (la app estuvo cerrada un rato). La pantalla no puede renovarlo
 * desde el servidor, así que lo renueva el celular (guarda las cookies nuevas) y recarga la misma
 * dirección. Si no se puede (sesión cerrada en otro lado) o ya se intentó varias veces, al login.
 */
export function Renovando() {
  useEffect(() => {
    // Cuántas veces se intentó en los últimos 60 s, para no recargar sin fin. Si sessionStorage
    // no anda (modo privado raro), se usa window.name, que también sobrevive a la recarga.
    const leer = () => {
      try {
        return sessionStorage.getItem(CLAVE);
      } catch {
        return window.name.startsWith(CLAVE) ? window.name.slice(CLAVE.length) : null;
      }
    };
    const guardar = (v: string) => {
      try {
        sessionStorage.setItem(CLAVE, v);
      } catch {
        window.name = CLAVE + v;
      }
    };
    let previo: { n: number; t: number } | null = null;
    try {
      previo = JSON.parse(leer() ?? "null");
    } catch {}
    const intentos = previo && Date.now() - previo.t < 60_000 ? previo.n : 0;
    guardar(JSON.stringify({ n: intentos + 1, t: Date.now() }));
    const alLogin = () => window.location.replace("/login");
    if (intentos >= 2) return alLogin();
    // Sin respuesta en 25 s (sin señal en la ruta, Supabase caído): al login, que ofrece Face ID.
    // Supabase reintenta solo ante errores de red; con 3G puede tardar más de 10 s.
    let listo = false;
    const limite = window.setTimeout(() => !listo && alLogin(), 25_000);
    crearClienteNavegador()
      .auth.refreshSession()
      .then(({ data, error }) => {
        listo = true;
        return error || !data.session ? alLogin() : window.location.reload();
      })
      .catch(alLogin)
      .finally(() => window.clearTimeout(limite));
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-2xl font-bold text-slate-900">TrakRoad</p>
      <p role="status" className="flex items-center gap-3 text-lg text-slate-600">
        <Girando className="text-sky-700" />
        Un momento…
      </p>
    </main>
  );
}

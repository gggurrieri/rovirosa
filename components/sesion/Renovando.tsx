"use client";

import { useEffect } from "react";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

const CLAVE = "trakroad_renovando";

/**
 * El pase de Supabase venció (la app estuvo cerrada un rato). La pantalla no puede renovarlo
 * desde el servidor, así que lo renueva el celular (guarda las cookies nuevas) y recarga la misma
 * dirección. Si no se puede (sesión cerrada en otro lado) o ya se intentó varias veces, al login.
 */
export function Renovando() {
  useEffect(() => {
    let intentos = 0;
    try {
      const previo = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as { n: number; t: number } | null;
      intentos = previo && Date.now() - previo.t < 30_000 ? previo.n : 0;
      sessionStorage.setItem(CLAVE, JSON.stringify({ n: intentos + 1, t: Date.now() }));
    } catch {}
    const alLogin = () => window.location.replace("/login");
    if (intentos >= 2) return alLogin();
    // Sin respuesta en 10 s (sin señal, Supabase caído): al login, que ofrece Face ID.
    const limite = window.setTimeout(alLogin, 10_000);
    crearClienteNavegador()
      .auth.refreshSession()
      .then(({ data, error }) => (error || !data.session ? alLogin() : window.location.reload()))
      .catch(alLogin)
      .finally(() => window.clearTimeout(limite));
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-2xl font-bold text-slate-900">TrakRoad</p>
      <p role="status" className="text-lg text-slate-600">
        Un momento…
      </p>
    </main>
  );
}

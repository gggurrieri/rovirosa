"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

const nada = () => () => {};
import { almacen, useEquipo } from "@/components/useLlaves";
import { CLAVE_EQUIPO_CON_LLAVE, claveUltimoUso, mensajeErrorLlave } from "@/lib/bloqueo";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

/** "Entrar con Face ID": el celular reconoce a la persona y Supabase abre la sesión. */
export function BotonLlave() {
  const router = useRouter();
  const { soporta, desbloqueo } = useEquipo();
  const conLlave = useSyncExternalStore(nada, () => almacen.leer(CLAVE_EQUIPO_CON_LLAVE) === "1", () => false);
  const [estado, setEstado] = useState<{ entrando: boolean; error: string | null }>({ entrando: false, error: null });
  // En el login no hay sesión: el último uso guardado ya no vale (si no, al entrar con la
  // contraseña la app se bloquearía de inmediato).
  useEffect(() => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("trakroad_uso:"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);
  // Solo en equipos donde ya se activó Face ID: en los demás, el email y la contraseña de siempre.
  if (!soporta || !conLlave) return null;

  async function entrar() {
    setEstado({ entrando: true, error: null });
    const supabase = crearClienteNavegador();
    const { data, error } = await supabase.auth.signInWithPasskey();
    if (error || !data?.user) {
      setEstado({ entrando: false, error: mensajeErrorLlave(error) });
      return;
    }
    almacen.guardar(claveUltimoUso(data.user.id), String(Date.now()));
    // La sesión nueva ya está en las cookies: el servidor la lee al pedir Inicio.
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="mb-8 flex flex-col gap-3">
      <button
        type="button"
        onClick={entrar}
        disabled={estado.entrando}
        className="flex h-16 items-center justify-center gap-2 rounded-xl bg-slate-900 text-lg font-semibold text-white active:bg-slate-800 disabled:opacity-60"
      >
        {estado.entrando ? "Esperando…" : `🔐 Entrar con ${desbloqueo}`}
      </button>
      {estado.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {estado.error}
        </p>
      )}
      <p className="text-center text-sm text-slate-500">o con tu email y contraseña</p>
    </div>
  );
}

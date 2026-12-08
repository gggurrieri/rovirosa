"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { confirmarDesbloqueo } from "@/components/Bloqueo";
import { almacen, useEquipo } from "@/components/useLlaves";
import { CLAVE_EQUIPO_CON_LLAVE, claveUltimoUso, mensajeErrorLlave } from "@/lib/bloqueo";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

const nada = () => () => {};

/** "Entrar con Face ID": el celular reconoce a la persona y Supabase abre la sesión. */
export function BotonLlave({ automatico }: { automatico: boolean }) {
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
  const entrar = useCallback(async () => {
    setEstado({ entrando: true, error: null });
    const desde = performance.now();
    const supabase = crearClienteNavegador();
    const { data, error } = await supabase.auth.signInWithPasskey();
    if (error || !data?.user) {
      setEstado({ entrando: false, error: mensajeErrorLlave(error) });
      return;
    }
    almacen.guardar(claveUltimoUso(data.user.id), String(Date.now()));
    await confirmarDesbloqueo(performance.now() - desde); // el bloqueo del servidor también arranca de cero
    // La sesión nueva ya está en las cookies: una sola carga de Inicio, que el servidor arma con
    // ella (antes eran dos seguidas, replace + refresh, y en servidores fríos sumaban segundos).
    window.location.replace("/");
  }, []);

  // Al abrir el login en un equipo con Face ID, se pide solo (salvo que recién haya cerrado sesión).
  // Si el iPhone exige un toque antes, falla en silencio y queda el botón.
  const intentado = useRef(false);
  useEffect(() => {
    if (!automatico || !soporta || !conLlave || intentado.current) return;
    intentado.current = true;
    void entrar();
  }, [automatico, soporta, conLlave, entrar]);

  // Solo en equipos donde ya se activó Face ID: en los demás, el email y la contraseña de siempre.
  if (!soporta || !conLlave) return null;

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
      <p className="text-center text-sm text-slate-600">o con tu email y contraseña</p>
    </div>
  );
}

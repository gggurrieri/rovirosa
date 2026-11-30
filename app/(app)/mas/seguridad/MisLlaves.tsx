"use client";

import { useCallback, useEffect, useState } from "react";
import { activarLlave } from "@/components/activarLlave";
import { avisarLlaveAlServidor } from "@/components/Bloqueo";
import { estiloCampo } from "@/components/ui";
import { almacen, useEquipo } from "@/components/useLlaves";
import { CLAVE_EQUIPO_CON_LLAVE, claveLlave } from "@/lib/bloqueo";
import { formatearFecha } from "@/lib/formato";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

type Llave = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };

/** Llaves de acceso del usuario: ver, agregar la de este equipo y quitar (por ejemplo, la de un celular perdido). */
export function MisLlaves({ userId, email, autenticadoEn }: { userId: string; email: string; autenticadoEn: number | null }) {
  const { soporta, desbloqueo } = useEquipo();
  const [llaves, setLlaves] = useState<Llave[] | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [deEsteEquipo, setDeEsteEquipo] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const { data, error } = await crearClienteNavegador().auth.passkey.list();
    if (error) {
      setMensaje({ tipo: "error", texto: "No se pudieron leer tus llaves. Probá de nuevo en un rato." });
      setLlaves([]);
      return;
    }
    setLlaves(data ?? []);
    setDeEsteEquipo(almacen.leer(claveLlave(userId)));
  }, [userId]);

  useEffect(() => {
    // Las llaves las guarda Supabase Auth y solo se leen con la sesión del navegador.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [cargar]);

  // Agregar una llave deja entrar sin contraseña para siempre: si no se identificó hace poco,
  // primero se pide la contraseña (así alguien con el celular abierto no puede sumar la suya).
  const [pideClave, setPideClave] = useState(false);
  const [clave, setClave] = useState("");

  async function agregar() {
    setOcupado(true);
    setMensaje(null);
    // Se mira al tocar (no al abrir la pantalla): si quedó abierta horas, vuelve a pedir la contraseña
    const reciente = autenticadoEn !== null && Date.now() / 1000 - autenticadoEn <= 600;
    if (!reciente) {
      if (!pideClave) {
        setPideClave(true);
        setOcupado(false);
        return;
      }
      const { error } = await crearClienteNavegador().auth.signInWithPassword({ email, password: clave });
      if (error) {
        setOcupado(false);
        setMensaje({ tipo: "error", texto: "La contraseña no es correcta." });
        return;
      }
      setClave("");
      setPideClave(false);
    }
    const r = await activarLlave(userId);
    setOcupado(false);
    if (r.ok) setMensaje({ tipo: "ok", texto: `Listo. En este equipo ya entrás con ${desbloqueo}.` });
    else if (r.error) setMensaje({ tipo: "error", texto: r.error });
    await cargar();
  }

  async function quitar(llave: Llave) {
    if (!window.confirm(`¿Quitar la llave "${llave.friendly_name ?? "sin nombre"}"? En ese equipo vas a tener que entrar con la contraseña.`)) return;
    setOcupado(true);
    const { error } = await crearClienteNavegador().auth.passkey.delete({ passkeyId: llave.id });
    setOcupado(false);
    if (error) {
      setMensaje({ tipo: "error", texto: "No se pudo quitar la llave. Probá de nuevo." });
      return;
    }
    if (deEsteEquipo === llave.id) {
      almacen.borrar(claveLlave(userId));
      almacen.borrar(CLAVE_EQUIPO_CON_LLAVE);
      await avisarLlaveAlServidor(false);
    }
    setMensaje({ tipo: "ok", texto: "Llave quitada." });
    await cargar();
  }

  const esteEquipoTiene = !!deEsteEquipo;

  return (
    <section aria-label="Mis llaves de acceso" className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Mis llaves de acceso</h2>
      <p className="text-sm text-slate-600">
        Con una llave entrás con Face ID o huella, sin contraseña. El reconocimiento lo hace tu equipo: TrakRoad no guarda tu cara ni tu huella.
      </p>
      {llaves === null ? (
        <p className="text-base text-slate-600">Cargando…</p>
      ) : llaves.length === 0 ? (
        <p className="text-base text-slate-600">Todavía no tenés llaves. Entrás con tu email y contraseña.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {llaves.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-base font-medium">
                  {l.friendly_name ?? "Llave sin nombre"} {deEsteEquipo === l.id && <span className="text-sm font-normal text-emerald-700">(este equipo)</span>}
                </p>
                <p className="text-sm text-slate-600">
                  Creada el {formatearFecha(l.created_at.slice(0, 10))}
                  {l.last_used_at ? ` · usada por última vez el ${formatearFecha(l.last_used_at.slice(0, 10))}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => quitar(l)} disabled={ocupado} className="min-h-11 shrink-0 px-2 text-sm font-medium text-red-700 disabled:opacity-60">
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {llaves && llaves.length > 0 && (
        <p className="text-sm text-slate-600">
          Si ves una llave que no reconocés, quitala: cambiar la contraseña no borra las llaves.
        </p>
      )}
      {mensaje && (
        <p role={mensaje.tipo === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-base ${mensaje.tipo === "error" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}>
          {mensaje.texto}
        </p>
      )}
      {soporta && !esteEquipoTiene && pideClave && (
        <label className="flex flex-col gap-1">
          <span className="text-base font-medium text-tinta-2">Para agregar una llave, escribí tu contraseña</span>
          <input
            type="password"
            autoComplete="current-password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className={estiloCampo}
          />
        </label>
      )}
      {soporta && !esteEquipoTiene && (
        <button type="button" onClick={agregar} disabled={ocupado} className="h-14 rounded-xl bg-sky-700 text-lg font-semibold text-white active:bg-sky-800 disabled:opacity-60">
          {ocupado ? "Esperando…" : `Activar ${desbloqueo} en este equipo`}
        </button>
      )}
      {!soporta && <p className="text-sm text-slate-600">Este navegador no permite llaves de acceso.</p>}
    </section>
  );
}

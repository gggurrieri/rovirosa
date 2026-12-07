"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { almacen, useEquipo } from "@/components/useLlaves";
import { claveLlave, claveUltimoUso, debeBloquear, mensajeErrorLlave } from "@/lib/bloqueo";
import { crearClienteNavegador } from "@/lib/supabase/navegador";
import { type Desafio, tomarDesafioAnticipado } from "@/lib/desafio-llave";
// Las piezas de la llave que usa Supabase por dentro (signInWithPasskey), para hacerla en pasos.
import {
  deserializeCredentialRequestOptions,
  getCredential,
  serializeCredentialRequestResponse,
  webAuthnAbortService,
} from "@supabase/auth-js/dist/module/lib/webauthn";

// El estado "bloqueado" vive en <html data-bloqueado>: lo pone el script de arriba antes de
// mostrar la página, y este componente lo lee y lo cambia.
const estaBloqueado = () => document.documentElement.dataset.bloqueado === "1";
function escucharBloqueo(avisar: () => void) {
  const observador = new MutationObserver(avisar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-bloqueado"] });
  return () => observador.disconnect();
}
const bloquear = () => {
  document.documentElement.dataset.bloqueado = "1";
};
const desbloquearPagina = () => {
  delete document.documentElement.dataset.bloqueado;
};

const CADA = 10_000; // guarda el último uso como mucho cada 10 segundos
const LATIDO = 60_000; // y le avisa al servidor que sigue usándola como mucho cada minuto…
/** …o más seguido si el bloqueo es corto: el servidor nunca queda más de un cuarto del plazo atrás. */
export const cadaLatido = (minutos: number) => (minutos > 0 ? Math.min(LATIDO, Math.max(CADA, (minutos * 60_000) / 4)) : LATIDO);

/** El servidor lleva su propia cuenta del bloqueo (cookie httpOnly): se le avisa si este equipo tiene llave. */
export const avisarLlaveAlServidor = (conLlave: boolean) =>
  fetch("/desbloquear/armar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conLlave }) }).catch(() => {});
/** Después de identificarse con la llave, el servidor también desbloquea (revisa que sea reciente). */
export const confirmarDesbloqueo = () => fetch("/desbloquear/confirmar", { method: "POST" }).then((r) => r.ok).catch(() => false);

/**
 * Pantalla de bloqueo por inactividad: tapa todo y pide Face ID (o volver a entrar con la contraseña).
 * Con `volver`, es la página /desbloquear (a donde manda el servidor): siempre bloqueada y, al
 * desbloquear, vuelve a esa dirección.
 */
export function Bloqueo({ userId, minutos, volver }: { userId: string; minutos: number; volver?: string }) {
  const router = useRouter();
  const { desbloqueo } = useEquipo();
  const bloqueadoEnPagina = useSyncExternalStore(escucharBloqueo, estaBloqueado, () => false);
  const bloqueado = volver !== undefined || bloqueadoEnPagina;
  const [estado, setEstado] = useState<{ esperando: boolean; error: string | null }>({ esperando: false, error: null });
  const ultimoGuardado = useRef(0);
  const ultimoLatido = useRef(0);

  const conLlave = useCallback(() => !!almacen.leer(claveLlave(userId)), [userId]);
  const marcarUso = useCallback(
    (forzar = false) => {
      const ahora = Date.now();
      if (!forzar && ahora - ultimoGuardado.current < CADA) return;
      ultimoGuardado.current = ahora;
      almacen.guardar(claveUltimoUso(userId), String(ahora));
      // Leer o completar un formulario largo también es usarla: que el servidor no la dé por inactiva.
      // Al pasar a segundo plano (forzar) se avisa siempre: así el servidor sabe la hora exacta.
      if (forzar || ahora - ultimoLatido.current >= cadaLatido(minutos)) {
        ultimoLatido.current = ahora;
        void fetch("/desbloquear/latido", { method: "POST", keepalive: true }).catch(() => {});
      }
    },
    [userId, minutos],
  );
  const revisar = useCallback(() => {
    const t = almacen.leer(claveUltimoUso(userId));
    if (conLlave() && debeBloquear(t ? Number(t) : null, Date.now(), minutos)) bloquear();
  }, [userId, minutos, conLlave]);

  // Le cuenta al servidor si este equipo tiene llave (con llave, el servidor también bloquea).
  useEffect(() => {
    if (volver === undefined) void avisarLlaveAlServidor(conLlave());
  }, [conLlave, volver]);

  useEffect(() => {
    if (volver !== undefined) return;
    // Al abrir: si el script de arriba ya ocultó la página, queda bloqueada; si no, cuenta como uso.
    if (!estaBloqueado()) marcarUso(true);

    const alUsar = () => {
      if (!estaBloqueado()) marcarUso();
    };
    const alCambiarVisibilidad = () => {
      // Al pasar a segundo plano se tapa el contenido: la vista de apps abiertas no muestra montos.
      if (document.visibilityState === "hidden") {
        if (!estaBloqueado()) marcarUso(true);
        document.documentElement.dataset.oculta = "1";
      } else {
        revisar();
        delete document.documentElement.dataset.oculta;
      }
    };
    const eventos = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    eventos.forEach((e) => window.addEventListener(e, alUsar, { passive: true }));
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    const reloj = window.setInterval(revisar, 15_000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, alUsar));
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      window.clearInterval(reloj);
    };
  }, [revisar, marcarUso, volver]);

  const desbloquear = useCallback(async () => {
    setEstado({ esperando: true, error: null });
    const supabase = crearClienteNavegador();
    // 1. El desafío: el que se pidió apenas se abrió la app (script del <head>) o, si no hay o
    //    está por vencer, uno nuevo.
    let desafio = await tomarDesafioAnticipado();
    if (!desafio) {
      const { data, error } = await supabase.auth.passkey.startAuthentication();
      if (error || !data) {
        setEstado({ esperando: false, error: mensajeErrorLlave(error) });
        return;
      }
      desafio = data as Desafio;
    }
    // 2. Face ID (o huella) firma el desafío en el equipo.
    const { data: credencial, error: errorLlave } = await getCredential({
      publicKey: deserializeCredentialRequestOptions(desafio.options as Parameters<typeof deserializeCredentialRequestOptions>[0]),
      signal: webAuthnAbortService.createNewAbortSignal(),
    });
    if (errorLlave || !credencial) {
      setEstado({ esperando: false, error: mensajeErrorLlave(errorLlave ?? { message: "credential" }) });
      return;
    }
    // 3. Un solo viaje al servidor: verifica la firma con Supabase, guarda la sesión y desbloquea.
    const r = await fetch("/desbloquear/llave", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeId: desafio.challenge_id, credential: serializeCredentialRequestResponse(credencial) }),
    }).catch(() => null);
    const cuerpo = (await r?.json().catch(() => null)) as { ok?: boolean; uid?: string; otraPersona?: boolean; error?: { code?: string } } | null;
    if (r?.status === 409 || (cuerpo?.uid && cuerpo.uid !== userId)) {
      // Llave de otra persona (equipo compartido): el servidor no guardó nada; se vuelve a entrar.
      setEstado({ esperando: false, error: "Esa llave es de otra persona. Entrá de nuevo con la tuya o con tu email y contraseña." });
      window.setTimeout(() => router.replace("/login"), 2500);
      return;
    }
    if (cuerpo?.error?.code === "sin_sesion") {
      window.location.replace("/login"); // la sesión se cerró en otro lado: entrar de nuevo
      return;
    }
    if (!r?.ok || !cuerpo?.ok) {
      setEstado({
        esperando: false,
        error: cuerpo?.error ? mensajeErrorLlave(cuerpo.error) : "No se pudo desbloquear. Probá de nuevo o entrá con tu email y contraseña.",
      });
      return;
    }
    marcarUso(true);
    setEstado({ esperando: false, error: null });
    if (volver !== undefined) {
      window.location.replace(volver); // una sola carga (volver ya viene validado: siempre una ruta propia)
      return;
    }
    desbloquearPagina();
  }, [userId, marcarUso, router, volver]);

  // Apenas aparece el bloqueo (con la app a la vista), se pide Face ID solo, como en las apps de
  // los bancos. Si el iPhone exige un toque antes, falla en silencio y queda el botón.
  const intentado = useRef(false);
  useEffect(() => {
    if (!bloqueado) {
      intentado.current = false;
      return;
    }
    if (intentado.current || document.visibilityState !== "visible") return;
    intentado.current = true;
    void desbloquear();
  }, [bloqueado, desbloquear]);

  if (!bloqueado) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="TrakRoad bloqueado" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-sky-700 px-6 text-white">
      <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-4xl font-bold text-sky-700">T</div>
      <div className="text-center">
        <p className="text-2xl font-bold">TrakRoad</p>
        <p className="mt-2 text-base text-sky-100">Se bloqueó porque no la usaste por un rato.</p>
      </div>
      <button
        type="button"
        onClick={desbloquear}
        disabled={estado.esperando}
        className="flex h-16 w-full max-w-sm items-center justify-center rounded-xl bg-white text-lg font-semibold text-sky-800 active:bg-sky-50 disabled:opacity-60"
      >
        {estado.esperando ? "Esperando…" : `🔐 Desbloquear con ${desbloqueo}`}
      </button>
      {estado.error && (
        <p role="alert" className="max-w-sm rounded-xl bg-white/15 px-4 py-3 text-center text-base">
          {estado.error}
        </p>
      )}
      {/* Ruta propia (no una acción de esta página): con el bloqueo vencido, el servidor rechaza las acciones */}
      <form action="/desbloquear/salir" method="post">
        <button type="submit" className="min-h-11 px-3 text-base font-medium text-sky-100 underline">
          Entrar con email y contraseña
        </button>
      </form>
    </div>
  );
}

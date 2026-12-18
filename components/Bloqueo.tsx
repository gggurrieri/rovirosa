"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { almacen, useEquipo } from "@/components/useLlaves";
import { claveLlave, claveUltimoUso, debeBloquear, mensajeErrorLlave } from "@/lib/bloqueo";
import { crearClienteNavegador } from "@/lib/supabase/navegador";
import { Girando } from "@/components/sesion/Girando";
import { soltarEsteNavegador } from "@/components/soltarPush";
import { type Desafio, descartarDesafioAnticipado, guardarDesafio, tomarDesafioAnticipado } from "@/lib/desafio-llave";
// Las piezas de la llave que usa Supabase por dentro (signInWithPasskey), para hacerla en pasos.
import {
  browserSupportsWebAuthn,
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

const OTRA_PERSONA = "otra_persona";
const SIN_SESION = "sin_sesion";

/**
 * "Entrar con email y contraseña": cierra la sesión, borra el bloqueo y va al login. Antes, este
 * navegador deja de recibir las notificaciones de la cuenta (puede entrar otra persona).
 */
async function salirAlLogin() {
  const endpoint = await soltarEsteNavegador();
  const f = document.createElement("form");
  f.method = "post";
  f.action = "/desbloquear/salir";
  if (endpoint) {
    const campo = document.createElement("input");
    campo.type = "hidden";
    campo.name = "endpoint_push";
    campo.value = endpoint;
    f.appendChild(campo);
  }
  document.body.appendChild(f);
  f.submit();
}

/**
 * Desbloquear con la llave: desafío (el pedido al abrir, o uno nuevo), Face ID y un solo viaje al
 * servidor. Devuelve null si desbloqueó, OTRA_PERSONA, SIN_SESION, "" si se canceló, o el mensaje.
 */
async function desbloquearConLlave(userId: string, alFirmar: () => void): Promise<string | null> {
  if (!browserSupportsWebAuthn()) return mensajeErrorLlave({ name: "NotSupportedError" });
  let desafio = await tomarDesafioAnticipado();
  if (!desafio) {
    const { data, error } = await crearClienteNavegador().auth.passkey.startAuthentication();
    if (error || !data) return mensajeErrorLlave(error?.code || error?.name ? error : { code: "error_temporal" }) ?? "";
    desafio = data as Desafio;
    guardarDesafio(desafio); // si se cancela Face ID, el próximo toque lo reusa
  }
  const { data: credencial, error: errorLlave } = await getCredential({
    // Siempre pedir Face ID, huella o código (el servidor lo exige para desbloquear).
    publicKey: deserializeCredentialRequestOptions({ ...desafio.options, userVerification: "required" } as Parameters<typeof deserializeCredentialRequestOptions>[0]),
    signal: webAuthnAbortService.createNewAbortSignal(),
  });
  if (errorLlave || !credencial) return mensajeErrorLlave(errorLlave ?? { code: "error_temporal" }) ?? "";
  alFirmar(); // Face ID listo: ahora "Entrando…"
  const cuerpo = JSON.stringify({ challengeId: desafio.challenge_id, credential: serializeCredentialRequestResponse(credencial) });
  descartarDesafioAnticipado(); // Supabase no acepta el mismo desafío dos veces
  const r = await fetch("/desbloquear/llave", { method: "POST", headers: { "content-type": "application/json" }, body: cuerpo }).catch(() => null);
  if (!r) return "Sin conexión. Revisá la señal y probá de nuevo.";
  const respuesta = (await r.json().catch(() => null)) as { ok?: boolean; uid?: string; error?: { code?: string } } | null;
  if (r.status === 409 || (respuesta?.uid && respuesta.uid !== userId)) return OTRA_PERSONA;
  if (respuesta?.error?.code === "sin_sesion") return SIN_SESION;
  if (r.ok && respuesta?.ok) return null;
  return mensajeErrorLlave(respuesta?.error ?? { code: "error_temporal" }) ?? "";
}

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
  const [estado, setEstado] = useState<{ esperando: boolean; error: string | null; entrando?: boolean }>({ esperando: false, error: null });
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
    let error: string | null = null;
    try {
      error = await desbloquearConLlave(userId, () => setEstado({ esperando: true, error: null, entrando: true }));
    } catch {
      // Algo inesperado (opciones raras, una extensión del navegador): que el botón vuelva a andar.
      error = "No se pudo usar la llave de acceso. Probá de nuevo o entrá con tu email y contraseña.";
    }
    if (error === OTRA_PERSONA) {
      setEstado({ esperando: false, error: "Esa llave es de otra persona. Entrá de nuevo con la tuya o con tu email y contraseña." });
      // A entrar de nuevo: cierra la sesión de quien estaba y va al login (sin Face ID automático).
      window.setTimeout(() => salirAlLogin(), 2500);
      return;
    }
    if (error === SIN_SESION) {
      window.location.replace("/login"); // la sesión se cerró en otro lado: entrar de nuevo
      return;
    }
    if (error !== null) {
      setEstado({ esperando: false, error: error || null }); // "" = cancelado: sin mensaje
      return;
    }
    marcarUso(true);
    if (volver !== undefined) {
      window.location.replace(volver); // una sola carga (volver ya viene validado: siempre una ruta propia)
      return; // sigue "Entrando…" hasta que carga la pantalla
    }
    setEstado({ esperando: false, error: null });
    desbloquearPagina();
  }, [userId, marcarUso, volver]);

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
      <div className="relative flex h-20 w-20 items-center justify-center">
        {/* Mientras espera: un halo que late alrededor del ícono (quieto con "reducir movimiento") */}
        {estado.esperando && <span aria-hidden="true" className="absolute inset-0 rounded-3xl bg-white/40 motion-safe:animate-ping" />}
        <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-4xl font-bold text-sky-700">T</div>
      </div>
      <div className="text-center">
        <p className="text-2xl font-bold">TrakRoad</p>
        <p className="mt-2 text-base text-sky-100">Se bloqueó porque no la usaste por un rato.</p>
      </div>
      <button
        type="button"
        onClick={desbloquear}
        disabled={estado.esperando}
        className="flex h-16 w-full max-w-sm items-center justify-center rounded-xl bg-white text-lg font-semibold text-sky-800 active:bg-sky-50 disabled:opacity-90"
      >
        {estado.esperando ? (
          <span role="status" className="flex items-center gap-3">
            <Girando />
            {estado.entrando ? "Entrando…" : `Abriendo ${desbloqueo}…`}
          </span>
        ) : (
          `🔐 Desbloquear con ${desbloqueo}`
        )}
      </button>
      {estado.error && (
        <p role="alert" className="max-w-sm rounded-xl bg-white/15 px-4 py-3 text-center text-base">
          {estado.error}
        </p>
      )}
      {/* Ruta propia (no una acción de esta página): con el bloqueo vencido, el servidor rechaza las acciones */}
      <form
        action="/desbloquear/salir"
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          salirAlLogin();
        }}
      >
        <button type="submit" className="min-h-11 px-3 text-base font-medium text-sky-100 underline">
          Entrar con email y contraseña
        </button>
      </form>
      <Link
        href="/ayuda/bloqueo?desde=desbloquear"
        prefetch={false}
        onClick={(e) => {
          // Lleva la pantalla donde estaba, para volver ahí al desbloquear desde la ayuda.
          e.preventDefault();
          const donde = volver ?? `${window.location.pathname}${window.location.search}`;
          router.push(`/ayuda/bloqueo?desde=desbloquear&volver=${encodeURIComponent(donde)}`);
        }}
        className="flex min-h-11 items-center px-3 text-base font-medium text-sky-100 underline"
      >
        ¿Necesitás ayuda?
      </Link>
    </div>
  );
}

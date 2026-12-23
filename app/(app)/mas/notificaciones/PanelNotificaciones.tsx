"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Aviso, Boton, Tarjeta } from "@/components/ui";
import { Interruptor } from "@/components/ui/Interruptor";
import { useNotificaciones } from "@/components/useNotificaciones";
import { sistemaDe } from "@/lib/bloqueo";
import { ejemplos, llegaConSilencio, type PreferenciasNotificacion } from "@/lib/notificaciones";
import { guardarPreferencias, probar } from "./actions";

const nada = () => () => {};
const HORAS = Array.from({ length: 24 }, (_, h) => h);

/** «este celular» en pantallas táctiles, «esta computadora» con mouse. */
function useEquipoTexto() {
  return useSyncExternalStore(
    nada,
    () => (window.matchMedia?.("(pointer: coarse)").matches ? "este celular" : "esta computadora"),
    () => "este celular",
  );
}

function useSistema() {
  return useSyncExternalStore(nada, () => sistemaDe(navigator.userAgent), () => "otro" as const);
}

function TituloTarjeta({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 text-lg font-semibold text-tinta">{children}</h2>;
}

function Dispositivo({ activos }: { activos: string[] }) {
  const { estado, endpoint, error, activar, desactivar } = useNotificaciones(activos);
  const equipo = useEquipoTexto();
  const sistema = useSistema();
  const [ocupado, setOcupado] = useState(false);
  const [prueba, setPrueba] = useState<{ ok: boolean; texto: string } | null>(null);
  const otros = activos.filter((e) => e !== (estado === "activo" ? endpoint : null)).length;

  const correr = async (f: () => Promise<unknown>) => {
    setOcupado(true);
    setPrueba(null);
    try {
      await f();
    } catch {
      setPrueba({ ok: false, texto: "No se pudo. Revisá la conexión y probá de nuevo." });
    } finally {
      setOcupado(false);
    }
  };

  let cuerpo: React.ReactNode;
  if (estado === "cargando") cuerpo = <p className="text-base text-tinta-3">Revisando {equipo}…</p>;
  else if (estado === "iphone_sin_instalar")
    cuerpo = (
      <div className="flex flex-col gap-3">
        <Aviso tono="info">En iPhone, las notificaciones andan solo con TrakRoad instalada en la pantalla de inicio.</Aviso>
        <Boton href="/mas/instalar" variante="secundario" tamano="accion" ancho>
          📲 Instalar TrakRoad
        </Boton>
      </div>
    );
  else if (estado === "no")
    cuerpo = <p className="text-base text-tinta-2">Este navegador no puede recibir notificaciones. Abrí TrakRoad en Chrome (Android) o instalala en el iPhone.</p>;
  else if (estado === "denegado")
    cuerpo = (
      <div className="flex flex-col gap-3">
        <p className="text-base text-tinta-2">Las notificaciones están bloqueadas en {equipo}. Para habilitarlas:</p>
        <p className="rounded-control bg-fondo px-4 py-3 text-base text-tinta">
          {sistema === "ios"
            ? "Ajustes → Notificaciones → TrakRoad → Permitir notificaciones."
            : sistema === "android"
              ? "Tocá el candado al lado de la dirección (o ⋮ → Configuración del sitio) → Notificaciones → Permitir."
              : "Hacé clic en el candado al lado de la dirección → Notificaciones → Permitir."}
        </p>
        <Boton variante="secundario" ancho onClick={() => location.reload()}>
          Ya lo habilité
        </Boton>
      </div>
    );
  else if (estado === "inactivo")
    cuerpo = (
      <div className="flex flex-col gap-2">
        <Boton tamano="accion" ancho enviando={ocupado} textoEnviando="Esperando permiso…" onClick={() => correr(activar)}>
          🔔 Activar notificaciones en {equipo}
        </Boton>
        <p className="text-sm text-tinta-3">Te llegan aunque la app esté cerrada.</p>
      </div>
    );
  else
    cuerpo = (
      <div className="flex flex-col gap-3">
        <p className="text-base font-semibold text-exito-fuerte">✅ Activas en {equipo}.</p>
        <Boton
          variante="secundario"
          ancho
          enviando={ocupado}
          textoEnviando="Mandando…"
          onClick={() =>
            correr(async () => {
              const r = await probar();
              setPrueba(r.ok ? { ok: true, texto: "Listo: te mandamos una de prueba. Si no la ves, revisá que el celular no esté en No molestar." } : { ok: false, texto: r.error });
            })
          }
        >
          Mandarme una de prueba
        </Boton>
        <Boton variante="texto" onClick={() => correr(desactivar)} disabled={ocupado}>
          Desactivar en {equipo}
        </Boton>
      </div>
    );

  return (
    <Tarjeta aria-label="Este dispositivo">
      <TituloTarjeta>Este dispositivo</TituloTarjeta>
      <div className="flex flex-col gap-3">
        {cuerpo}
        {error && <Aviso tono="error">{error}</Aviso>}
        {prueba && <Aviso tono={prueba.ok ? "exito" : "error"}>{prueba.texto}</Aviso>}
        {otros > 0 && (
          <p className="text-sm text-tinta-3">
            {estado === "activo" ? "También están activas en " : "Están activas en "}
            {otros === 1 ? "1 dispositivo más" : `${otros} dispositivos más`}.
          </p>
        )}
      </div>
    </Tarjeta>
  );
}

function Ejemplo({ titulo, cuerpo }: { titulo: string; cuerpo: string }) {
  return (
    <div className="flex gap-3 rounded-control bg-fondo p-3">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primario text-sm font-bold text-white">
        T
      </span>
      <div className="min-w-0">
        <p className="text-xs text-tinta-3">TrakRoad · ahora</p>
        <p className="text-base font-semibold text-tinta">{titulo}</p>
        <p className="text-sm text-tinta-2">{cuerpo}</p>
      </div>
    </div>
  );
}

export function PanelNotificaciones({
  inicial,
  activos,
  horaResumen,
  horaViaje,
  conPedidos = false,
}: {
  inicial: PreferenciasNotificacion;
  activos: string[];
  horaResumen: number;
  horaViaje: number;
  /** La empresa tiene prendidas las próximas salidas: se puede avisar de los pedidos de lugar. */
  conPedidos?: boolean;
}) {
  const [prefs, setPrefs] = useState(inicial);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const confirmado = useRef(inicial);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (reloj.current && clearTimeout(reloj.current)), []);

  // Un cambio por vez (mientras guarda, los controles quedan quietos): lo que se ve es lo guardado.
  async function cambiar(cambio: Partial<PreferenciasNotificacion>) {
    if (guardando) return;
    const nuevo = { ...confirmado.current, ...cambio };
    setPrefs(nuevo);
    setError(null);
    setGuardado(false);
    setGuardando(true);
    let ok = false;
    try {
      ok = (await guardarPreferencias(nuevo)).ok;
    } catch {
      ok = false; // sin conexión: la acción ni llegó al servidor
    } finally {
      setGuardando(false);
    }
    if (!ok) {
      setPrefs(confirmado.current); // vuelve a lo último guardado
      setError("No se pudo guardar. Revisá la conexión y probá de nuevo.");
      return;
    }
    confirmado.current = nuevo;
    setGuardado(true);
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setGuardado(false), 2000);
  }

  const ej = ejemplos(prefs.ocultar_montos);
  const tapados = [
    prefs.resumen_cobros && !llegaConSilencio(horaResumen, prefs.silencio_desde, prefs.silencio_hasta) && "el resumen de cobros",
    prefs.proximo_viaje && !llegaConSilencio(horaViaje, prefs.silencio_desde, prefs.silencio_hasta) && "el aviso de los viajes de mañana",
    prefs.mantenimiento && !llegaConSilencio(horaResumen, prefs.silencio_desde, prefs.silencio_hasta) && "el de mantenimiento",
  ].filter(Boolean);

  // Desde 1280 px, dos columnas: a la izquierda qué avisar; a la derecha cómo se ven y el silencio.
  return (
    <div className="flex flex-col gap-5 min-[1400px]:grid min-[1400px]:grid-cols-2 min-[1400px]:items-start xl:menu-cerrado:grid xl:menu-cerrado:grid-cols-2 xl:menu-cerrado:items-start">
      <div className="flex flex-col gap-5">
          <Dispositivo activos={activos} />

          <Tarjeta aria-label="Qué avisar">
            <div className="flex items-baseline justify-between gap-3">
              <TituloTarjeta>Qué avisar</TituloTarjeta>
              <p role="status" className="text-sm font-medium text-exito-fuerte">
                {guardado ? "Guardado" : ""}
              </p>
            </div>
            <div className="flex flex-col divide-y divide-borde">
              <Interruptor
                titulo="💸 Resumen de cobros"
                detalle={`Desde las ${horaResumen}, una vez por día. Solo si hay plata pendiente.`}
                activo={prefs.resumen_cobros}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ resumen_cobros: v })}
              />
              <Interruptor
                titulo="💵 Entró un pago"
                detalle="Cuando otro usuario registra un cobro."
                activo={prefs.pagos}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ pagos: v })}
              />
              <Interruptor
                titulo="✅ Auto entregado"
                detalle="Cuando el chofer u otro usuario registra una entrega."
                activo={prefs.entregas}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ entregas: v })}
              />
              <Interruptor
                titulo="🚛 Mañana sale un viaje"
                detalle={`A las ${horaViaje} del día anterior, y si después se agrega otro.`}
                activo={prefs.proximo_viaje}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ proximo_viaje: v })}
              />
              <Interruptor
                titulo="🔧 Mantenimiento"
                detalle={`Service, VTV, seguro y otros, cuando se acercan o vencen. Desde las ${horaResumen}.`}
                activo={prefs.mantenimiento}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ mantenimiento: v })}
              />
              {conPedidos && (
                <Interruptor
                  titulo="🙋 Pedidos de lugar"
                  detalle="Cuando un cliente pide lugar en una próxima salida desde su link."
                  activo={prefs.pedidos}
                  deshabilitado={guardando}
                  onCambiar={(v) => cambiar({ pedidos: v })}
                />
              )}
              <Interruptor
                titulo="🔒 No mostrar montos"
                detalle="Para que no se vea la plata con el celular bloqueado."
                activo={prefs.ocultar_montos}
                deshabilitado={guardando}
                onCambiar={(v) => cambiar({ ocultar_montos: v })}
              />
            </div>
            {error && (
              <div className="mt-3">
                <Aviso tono="error">{error}</Aviso>
              </div>
            )}
          </Tarjeta>
      </div>
      <div className="flex flex-col gap-5">
          <Tarjeta aria-label="Cómo se ven">
            <TituloTarjeta>Cómo se ven</TituloTarjeta>
            <div className="flex flex-col gap-2">
              {prefs.resumen_cobros && <Ejemplo {...ej.resumen} />}
              {prefs.pagos && <Ejemplo {...ej.pago} />}
              {prefs.entregas && <Ejemplo {...ej.entrega} />}
              {prefs.proximo_viaje && <Ejemplo {...ej.viaje} />}
              {prefs.mantenimiento && <Ejemplo {...ej.mantenimiento} />}
              {conPedidos && prefs.pedidos && <Ejemplo {...ej.pedido} />}
              {!prefs.resumen_cobros && !prefs.pagos && !prefs.entregas && !prefs.proximo_viaje && !prefs.mantenimiento && !(conPedidos && prefs.pedidos) && (
                <p className="text-base text-tinta-3">Con todo apagado no te mandamos nada.</p>
              )}
            </div>
          </Tarjeta>

          <Tarjeta aria-label="Horario de silencio">
            <TituloTarjeta>Horario de silencio</TituloTarjeta>
            <p className="flex flex-wrap items-center gap-2 text-base text-tinta-2">
              No te mandamos nada desde las
              <select
                aria-label="Silencio desde"
                value={prefs.silencio_desde}
                disabled={guardando}
                onChange={(e) => cambiar({ silencio_desde: Number(e.target.value) })}
                className="min-h-toque rounded-control border border-borde-campo bg-superficie px-2 text-base text-tinta"
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
              hasta las
              <select
                aria-label="Silencio hasta"
                value={prefs.silencio_hasta}
                disabled={guardando}
                onChange={(e) => cambiar({ silencio_hasta: Number(e.target.value) })}
                className="min-h-toque rounded-control border border-borde-campo bg-superficie px-2 text-base text-tinta"
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
              .
            </p>
            {prefs.silencio_desde === prefs.silencio_hasta && <p className="mt-2 text-sm text-tinta-3">Con la misma hora en los dos, no hay horario de silencio.</p>}
            {tapados.length > 0 && (
              <div className="mt-3">
                <Aviso tono="advertencia">Con este horario no te llega {tapados.join(" ni ")}.</Aviso>
              </div>
            )}
          </Tarjeta>
      </div>
    </div>
  );
}

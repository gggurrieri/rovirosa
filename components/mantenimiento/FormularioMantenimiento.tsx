"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { type DatosMantenimientoForm, registrarMantenimiento } from "@/app/(app)/mantenimiento/actions";
import { CampoPlata } from "@/components/CampoPlata";
import { Aviso, Boton, Campo, ErrorFormulario, Opciones, estiloCampo } from "@/components/ui";
import { achicarFoto } from "@/lib/foto-ticket";

const OTRA = "otra";

/**
 * Registrar un mantenimiento: qué se hizo (un control del plan o una reparación), fecha, km,
 * costo, taller y foto de la factura. Si se corta la señal y se reintenta, no se duplica (mismo id).
 */
export function FormularioMantenimiento({
  unidadId,
  controles,
  controlInicial,
  hoy,
  kmSugerido,
  alTerminar,
}: {
  unidadId: string;
  controles: { id: string; nombre: string }[];
  controlInicial: string | null;
  hoy: string;
  kmSugerido: number | null;
  alTerminar: (mensaje: string | null) => void;
}) {
  const router = useRouter();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [que, setQue] = useState<string>(controlInicial ?? (controles.length === 0 ? OTRA : ""));
  const [fecha, setFecha] = useState(hoy);
  const [km, setKm] = useState(kmSugerido !== null ? new Intl.NumberFormat("es-AR").format(kmSugerido) : "");
  const [monto, setMonto] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [detalle, setDetalle] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function elegirFoto(archivo: File | undefined) {
    if (!archivo) return;
    setProcesandoFoto(true);
    setError(null);
    const url = await achicarFoto(archivo);
    setProcesandoFoto(false);
    if (url) setFoto(url);
    else setError("No pudimos leer esa foto. Probá sacarla de nuevo.");
  }

  async function guardar() {
    if (!que) {
      setError("Elegí qué se hizo.");
      return;
    }
    const datos: DatosMantenimientoForm = { id, unidad_id: unidadId, control_id: que === OTRA ? null : que, fecha, km, monto, proveedor, detalle, foto };
    setGuardando(true);
    setError(null);
    try {
      const r = await registrarMantenimiento(datos);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const nombre = que === OTRA ? detalle.trim() : (controles.find((c) => c.id === que)?.nombre ?? "Mantenimiento");
      setId(crypto.randomUUID());
      router.refresh();
      alTerminar(`${nombre}: guardado.`);
    } catch {
      setError("No se pudo guardar (¿sin señal?). Probá de nuevo: no se va a duplicar.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <Opciones
        nombre="que"
        etiqueta="¿Qué se hizo?"
        opciones={[...controles.map((c) => ({ valor: c.id, texto: c.nombre })), { valor: OTRA, texto: "Otra reparación" }]}
        valor={que || undefined}
        onCambio={(v) => {
          setQue(v);
          setError(null);
        }}
        columnas={2}
      />
      {que === OTRA && (
        <Campo etiqueta="¿Qué fue?">
          {(a) => <input {...a} maxLength={300} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Cambio de embrague" className={estiloCampo} />}
        </Campo>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha">{(a) => <input {...a} type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} className={estiloCampo} />}</Campo>
        <Campo etiqueta="Km del tablero">
          {(a) => <input {...a} inputMode="numeric" autoComplete="off" value={km} onChange={(e) => setKm(e.target.value)} placeholder="161.000" className={estiloCampo} />}
        </Campo>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Costo (opcional)">{(a) => <CampoPlata {...a} value={monto} onCambiar={setMonto} placeholder="$ 0" className={estiloCampo} />}</Campo>
        <Campo etiqueta="Taller (opcional)">
          {(a) => <input {...a} maxLength={80} value={proveedor} onChange={(e) => setProveedor(e.target.value)} placeholder="Taller Pérez" className={estiloCampo} />}
        </Campo>
      </div>
      {que !== OTRA && (
        <Campo etiqueta="Nota (opcional)">
          {(a) => <input {...a} maxLength={300} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Aceite y filtros" className={estiloCampo} />}
        </Campo>
      )}
      <div className="flex flex-col gap-2">
        <span className="text-base font-medium text-tinta-2">Foto de la factura (opcional)</span>
        {foto ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL local, sin optimizar */}
            <img src={foto} alt="Foto de la factura" className="h-20 w-20 rounded-control border border-borde object-cover" />
            <button type="button" onClick={() => setFoto(null)} className="flex min-h-11 items-center font-medium text-tinta-3">
              Quitar
            </button>
          </div>
        ) : (
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-control border-2 border-dashed border-borde-campo bg-superficie px-4 text-base font-semibold text-primario">
            {procesandoFoto ? "Preparando la foto…" : "📷 Sacar foto de la factura"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto de la factura" onChange={(e) => void elegirFoto(e.target.files?.[0])} />
          </label>
        )}
      </div>
      <ErrorFormulario error={error} />
      {kmSugerido === null && !km && <Aviso tono="info">Con los km, la app calcula cuándo toca el próximo.</Aviso>}
      <Boton type="submit" tamano="accion" ancho enviando={guardando} textoEnviando="Guardando…" disabled={procesandoFoto}>
        Guardar
      </Boton>
      <Boton variante="texto" onClick={() => alTerminar(null)} className="text-tinta-3">
        Cancelar
      </Boton>
    </form>
  );
}

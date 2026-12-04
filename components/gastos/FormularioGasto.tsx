"use client";

import { useEffect, useState } from "react";
import { CampoPlata } from "@/components/CampoPlata";
import { Aviso, Boton, Campo, ErrorFormulario, Opciones, estiloCampo } from "@/components/ui";
import { achicarFoto } from "@/lib/foto-ticket";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { TIPOS_GASTO, montoInusual, nombreTipo, validarGasto, type FormularioGasto as Formulario, type TipoGasto } from "@/lib/gastos";
import type { DatosGasto, ResultadoGasto } from "@/lib/gastos-servidor";

export type GastoGuardado = Omit<DatosGasto, "foto" | "aceptar_duplicado"> & { con_foto: boolean };

const VACIO = (hoy: string): Formulario => ({ tipo: "", fecha: hoy, monto: "", litros: "", km: "", detalle: "" });

/**
 * Cargar un gasto del viaje: tipo, monto, fecha, foto del ticket y, si es combustible, litros y
 * km del tablero (opcionales). Lo usan el chofer (con su link, en el celular) y la oficina.
 * Si se corta la señal, el gasto queda guardado en el celular para reintentar (mismo id: no se duplica).
 */
export function FormularioGasto({
  hoy,
  salida,
  registrar,
  alGuardar,
  cancelar,
  claveBorrador,
}: {
  hoy: string;
  salida: string;
  registrar: (d: DatosGasto) => Promise<ResultadoGasto>;
  alGuardar: (g: GastoGuardado) => void;
  cancelar?: () => void;
  /** Dónde guardar en el celular un gasto que no se pudo mandar (sin señal). */
  claveBorrador?: string;
}) {
  const [f, setF] = useState<Formulario>(() => VACIO(hoy));
  const [id, setId] = useState(() => crypto.randomUUID());
  const [foto, setFoto] = useState<string | null>(null);
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<null | "inusual" | "duplicado">(null);
  const [montoAviso, setMontoAviso] = useState(0);
  const [sinSenal, setSinSenal] = useState(false);

  // Un gasto que quedó sin mandar (se cortó la señal): se recupera al volver a abrir el link.
  useEffect(() => {
    if (!claveBorrador) return;
    try {
      const guardado = localStorage.getItem(claveBorrador);
      if (!guardado) return;
      const b = JSON.parse(guardado) as { id: string; f: Formulario; foto: string | null };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee una sola vez del celular al abrir
      setF(b.f);
      setId(b.id);
      setFoto(b.foto);
      setSinSenal(true);
    } catch {
      // Sin acceso al almacenamiento del celular: se carga de cero
    }
  }, [claveBorrador]);

  const cambiar = (campo: keyof Formulario, valor: string) => {
    setF((x) => ({ ...x, [campo]: valor }));
    setError(null);
    setConfirmar(null);
  };

  async function elegirFoto(archivo: File | undefined) {
    if (!archivo) return;
    setProcesandoFoto(true);
    setError(null);
    const url = await achicarFoto(archivo);
    setProcesandoFoto(false);
    if (url) setFoto(url);
    else setError("No pudimos leer esa foto. Probá sacarla de nuevo.");
  }

  function borrarBorrador() {
    if (!claveBorrador) return;
    try {
      localStorage.removeItem(claveBorrador);
    } catch {
      // nada que borrar
    }
  }

  async function guardar(opciones: { aceptarInusual?: boolean; aceptarDuplicado?: boolean } = {}) {
    const v = validarGasto(f, { hoy, salida });
    if (!v.ok) {
      setError(v.error);
      return;
    }
    if (!opciones.aceptarInusual && !opciones.aceptarDuplicado && montoInusual(v.valor.tipo, v.valor.monto_centavos)) {
      setMontoAviso(v.valor.monto_centavos);
      setConfirmar("inusual");
      return;
    }
    const datos: DatosGasto = { id, ...v.valor, foto, aceptar_duplicado: opciones.aceptarDuplicado === true };
    setGuardando(true);
    setError(null);
    setConfirmar(null);
    let r: ResultadoGasto;
    try {
      r = await registrar(datos);
    } catch {
      // Sin señal: queda en el celular para reintentar
      setGuardando(false);
      setSinSenal(true);
      if (claveBorrador) {
        try {
          localStorage.setItem(claveBorrador, JSON.stringify({ id, f, foto }));
        } catch {
          // Sin lugar en el celular: igual queda en pantalla
        }
      }
      return;
    }
    setGuardando(false);
    if (r.ok) {
      borrarBorrador();
      setSinSenal(false);
      alGuardar({ id: r.id, ...v.valor, con_foto: foto !== null });
      setF(VACIO(hoy));
      setFoto(null);
      setId(crypto.randomUUID());
    } else if ("duplicado" in r) {
      setConfirmar("duplicado");
    } else {
      setError(r.error);
    }
  }

  const tipo = f.tipo as TipoGasto | "";
  // Ícono arriba y nombre abajo: "Combustible" entra entero en media pantalla de 375 px
  const opciones = TIPOS_GASTO.map((t) => ({
    valor: t.valor,
    texto: (
      <span className="flex flex-col items-center py-1.5 leading-tight">
        <span aria-hidden="true" className="text-xl">
          {t.emoji}
        </span>
        {t.nombre}
      </span>
    ),
  }));

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      {sinSenal && (
        <Aviso tono="advertencia">No se pudo mandar el gasto (¿sin señal?). Quedó guardado en este celular: tocá Guardar gasto cuando tengas señal.</Aviso>
      )}
      <Opciones nombre="tipo" etiqueta="¿Qué gastaste?" opciones={opciones} valor={tipo || undefined} onCambio={(v) => cambiar("tipo", v)} columnas={2} />

      <Campo etiqueta="Monto">{(a) => <CampoPlata {...a} value={f.monto} onCambiar={(t) => cambiar("monto", t)} placeholder="$ 0" className={estiloCampo} />}</Campo>

      {tipo === "combustible" && (
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Litros (opcional)">
            {(a) => <input {...a} inputMode="decimal" autoComplete="off" value={f.litros} onChange={(e) => cambiar("litros", e.target.value)} placeholder="210,5" className={estiloCampo} />}
          </Campo>
          <Campo etiqueta="Km del tablero (opcional)">
            {(a) => <input {...a} inputMode="numeric" autoComplete="off" value={f.km} onChange={(e) => cambiar("km", e.target.value)} placeholder="154.320" className={estiloCampo} />}
          </Campo>
        </div>
      )}

      <Campo etiqueta="Fecha">
        {(a) => <input {...a} type="date" max={hoy} value={f.fecha} onChange={(e) => cambiar("fecha", e.target.value)} className={estiloCampo} />}
      </Campo>

      <Campo etiqueta={tipo === "otro" ? "¿Qué fue?" : "Detalle (opcional)"}>
        {(a) => (
          <input
            {...a}
            maxLength={200}
            value={f.detalle}
            onChange={(e) => cambiar("detalle", e.target.value)}
            placeholder={tipo === "peaje" ? "Peaje Zárate" : tipo === "otro" ? "Lavado del camión" : ""}
            className={estiloCampo}
          />
        )}
      </Campo>

      <div className="flex flex-col gap-2">
        <span className="text-base font-medium text-tinta-2">Foto del ticket</span>
        {foto ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL local, sin optimizar */}
            <img src={foto} alt="Foto del ticket" className="h-20 w-20 rounded-control border border-borde object-cover" />
            <div className="flex flex-col">
              <label className="flex min-h-11 cursor-pointer items-center font-medium text-primario">
                Cambiar foto
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void elegirFoto(e.target.files?.[0])} />
              </label>
              <button type="button" onClick={() => setFoto(null)} className="flex min-h-11 items-center text-left font-medium text-tinta-3">
                Quitar
              </button>
            </div>
          </div>
        ) : (
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-control border-2 border-dashed border-borde-campo bg-superficie px-4 text-base font-semibold text-primario">
            {procesandoFoto ? "Preparando la foto…" : "📷 Sacar foto del ticket"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto del ticket" onChange={(e) => void elegirFoto(e.target.files?.[0])} />
          </label>
        )}
        {!foto && <p className="text-sm text-tinta-3">Si no hay ticket, se puede guardar igual: la oficina lo va a ver como &ldquo;sin foto&rdquo;.</p>}
      </div>

      <ErrorFormulario error={error} />

      {confirmar === "inusual" && tipo && (
        <Aviso tono="advertencia">
          ¿{formatearPlata(montoAviso)} en {nombreTipo(tipo).toLowerCase()}? Revisá que no sobre un cero.
          <span className="mt-2 flex flex-wrap gap-2">
            <Boton tamano="compacto" onClick={() => void guardar({ aceptarInusual: true })}>
              Está bien, guardar
            </Boton>
            <Boton tamano="compacto" variante="secundario" onClick={() => setConfirmar(null)}>
              Corregir
            </Boton>
          </span>
        </Aviso>
      )}
      {confirmar === "duplicado" && tipo && (
        <Aviso tono="advertencia">
          Ya hay un gasto de {nombreTipo(tipo).toLowerCase()} por el mismo monto el {formatearFecha(f.fecha)} en este viaje. ¿Es otro distinto?
          <span className="mt-2 flex flex-wrap gap-2">
            <Boton tamano="compacto" onClick={() => void guardar({ aceptarDuplicado: true })}>
              Sí, es otro
            </Boton>
            <Boton
              tamano="compacto"
              variante="secundario"
              onClick={() => {
                setConfirmar(null);
                cancelar?.();
              }}
            >
              No, era el mismo
            </Boton>
          </span>
        </Aviso>
      )}

      {!confirmar && (
        <Boton type="submit" tamano="accion" ancho enviando={guardando} textoEnviando="Guardando…" disabled={procesandoFoto}>
          Guardar gasto
        </Boton>
      )}
      {cancelar && !confirmar && (
        <Boton variante="texto" onClick={cancelar} className="text-tinta-3">
          Cancelar
        </Boton>
      )}
    </form>
  );
}

"use client";

import { useEffect, useState } from "react";
import { CampoPlata } from "@/components/CampoPlata";
import { Aviso, Boton, Campo, ErrorFormulario, Opciones, estiloCampo } from "@/components/ui";
import { achicarFoto } from "@/lib/foto-ticket";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { TIPOS_GASTO, montoInusual, nombreTipo, validarGasto, type FormularioGasto as Formulario, type TipoGasto } from "@/lib/gastos";
import type { DatosGasto, ResultadoGasto } from "@/lib/gastos-servidor";
import { formatearEnMoneda, nombreMoneda } from "@/lib/monedas";

/** `monto_centavos` en pesos; en otra moneda, además `moneda` y `monto_moneda_centavos` (lo del ticket). */
export type GastoGuardado = Omit<DatosGasto, "foto" | "aceptar_duplicado" | "moneda"> & {
  con_foto: boolean;
  moneda: string;
  monto_moneda_centavos: number | null;
};

/** "5.000 CLP" o "$ 5.000", según la moneda del ticket. */
export const montoDelTicket = (g: { moneda?: string | null; monto_centavos: number; monto_moneda_centavos?: number | string | null }) =>
  g.moneda && g.moneda !== "ARS" && g.monto_moneda_centavos != null ? formatearEnMoneda(Number(g.monto_moneda_centavos), g.moneda) : formatearPlata(g.monto_centavos);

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
  monedas = [],
}: {
  hoy: string;
  salida: string;
  registrar: (d: DatosGasto) => Promise<ResultadoGasto>;
  alGuardar: (g: GastoGuardado) => void;
  cancelar?: () => void;
  /** Dónde guardar en el celular un gasto que no se pudo mandar (sin señal). */
  claveBorrador?: string;
  /** Monedas extranjeras con cotización cargada por la oficina (viajes a países limítrofes). */
  monedas?: string[];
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
  const [moneda, setMoneda] = useState("ARS");

  // Un gasto que quedó sin mandar (se cortó la señal): se recupera al volver a abrir el link.
  useEffect(() => {
    if (!claveBorrador) return;
    try {
      const guardado = localStorage.getItem(claveBorrador);
      if (!guardado) return;
      const b = JSON.parse(guardado) as { id: string; f: Formulario; foto: string | null; moneda?: string };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee una sola vez del celular al abrir
      setF(b.f);
      setId(b.id);
      setFoto(b.foto);
      setMoneda(b.moneda ?? "ARS");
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
    // En otra moneda no se sabe cuánto es en pesos hasta guardar: el control de monto raro es solo en pesos
    if (moneda === "ARS" && !opciones.aceptarInusual && !opciones.aceptarDuplicado && montoInusual(v.valor.tipo, v.valor.monto_centavos)) {
      setMontoAviso(v.valor.monto_centavos);
      setConfirmar("inusual");
      return;
    }
    const datos: DatosGasto = { id, ...v.valor, foto, aceptar_duplicado: opciones.aceptarDuplicado === true, moneda };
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
          localStorage.setItem(claveBorrador, JSON.stringify({ id, f, foto, moneda }));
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
      const extranjera = moneda !== "ARS";
      alGuardar({
        id: r.id,
        ...v.valor,
        monto_centavos: extranjera ? (r.monto_centavos ?? v.valor.monto_centavos) : v.valor.monto_centavos,
        moneda,
        monto_moneda_centavos: extranjera ? v.valor.monto_centavos : null,
        con_foto: foto !== null,
      });
      setF(VACIO(hoy));
      setMoneda("ARS");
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

      {monedas.length > 0 && (
        <Opciones
          nombre="moneda"
          etiqueta="¿En qué moneda es el ticket?"
          opciones={["ARS", ...monedas].map((m) => ({ valor: m, texto: m === "ARS" ? "$ Pesos" : `${m} · ${nombreMoneda(m)}` }))}
          valor={moneda}
          onCambio={(v) => {
            setMoneda(v);
            setConfirmar(null);
          }}
          columnas={2}
        />
      )}

      <Campo etiqueta={moneda === "ARS" ? "Monto" : `Monto en ${moneda} (lo que dice el ticket)`}>
        {(a) => <CampoPlata {...a} value={f.monto} onCambiar={(t) => cambiar("monto", t)} placeholder={moneda === "ARS" ? "$ 0" : `0 ${moneda}`} className={estiloCampo} />}
      </Campo>
      {moneda !== "ARS" && <p className="-mt-2 text-sm text-tinta-3">La oficina lo pasa a pesos con la cotización del día.</p>}

      {tipo === "combustible" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm text-tinta-3">Opcionales: sirven para controlar el consumo del camión.</legend>
          <div className="grid grid-cols-2 items-end gap-3">
            <Campo etiqueta="Litros">
              {(a) => <input {...a} inputMode="decimal" autoComplete="off" value={f.litros} onChange={(e) => cambiar("litros", e.target.value)} placeholder="Ej.: 210,5" className={estiloCampo} />}
            </Campo>
            <Campo etiqueta="Km del tablero">
              {(a) => <input {...a} inputMode="numeric" autoComplete="off" value={f.km} onChange={(e) => cambiar("km", e.target.value)} placeholder="Ej.: 154.320" className={estiloCampo} />}
            </Campo>
          </div>
        </fieldset>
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

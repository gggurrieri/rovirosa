"use client";

import { useActionState, useId, useState } from "react";
import { useFormStatus } from "react-dom";
import { Aviso, Chip, claseBoton, estiloCampo, estiloTextarea, Opciones } from "@/components/ui";
import { AYUDA_DETALLE, AYUDA_RETIRO, errorPedido, mensajeExitoPedido, notaPedido, opcionesCantidad, textoMasDeCuatro, YA_PEDISTE_CHIP } from "@/lib/salidas";
import { type EstadoPedirLugar, pedirLugar } from "./actions";

function BotonEnviar() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${claseBoton({ variante: "principal", tamano: "accion" })} w-full disabled:opacity-70`}>
      {pending ? "Enviando…" : "Pedir lugar"}
    </button>
  );
}

/**
 * «Pedir lugar» en la tarjeta de una salida. Se abre con <details> (anda sin JavaScript). Si ya
 * pidió, va el chip; al mandar bien, el aviso de éxito queda aunque la página se recargue. Si la base
 * dice que no, los datos escritos se conservan.
 */
export function PedirLugar({
  token,
  clave,
  envio,
  lugares,
  destino,
  empresa,
  hoy,
  yaPediste,
}: {
  token: string;
  clave: string;
  /** Clave única de este envío (la arma el servidor): un doble toque no duplica. */
  envio: string;
  lugares: number;
  destino: string;
  empresa: string;
  hoy: string;
  yaPediste: boolean;
}) {
  const [estado, accion] = useActionState<EstadoPedirLugar, FormData>(pedirLugar, { estado: "inicio" });
  const opciones = opcionesCantidad(lugares);
  // Controlados: si la base dice que no, lo escrito queda (React vacía los campos no controlados).
  const [cantidad, setCantidad] = useState("1");
  const [retiro, setRetiro] = useState("");
  const [entrega, setEntrega] = useState(destino);
  const [detalle, setDetalle] = useState("");
  const idDetalle = useId();
  const mas = textoMasDeCuatro(lugares, empresa);

  if (estado.estado === "ok") {
    return (
      <div className="mt-3">
        <Aviso tono="exito">{mensajeExitoPedido(estado, empresa, hoy)}</Aviso>
      </div>
    );
  }
  if (yaPediste) {
    return (
      <p className="mt-3">
        <Chip tono="advertencia">{YA_PEDISTE_CHIP}</Chip>
      </p>
    );
  }
  const error = estado.estado === "error" ? errorPedido(estado.motivo, empresa, estado.lugares) : null;

  return (
    <details className="group mt-3" open={error !== null || undefined}>
      <summary className={`${claseBoton({ variante: "principal", tamano: "accion" })} w-full cursor-pointer list-none group-open:hidden [&::-webkit-details-marker]:hidden`}>
        Pedir lugar
      </summary>
      <form action={accion} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="clave" value={clave} />
        <input type="hidden" name="envio" value={envio} />
        <div className="flex flex-col gap-1">
          <Opciones
            etiqueta="¿Cuántos autos?"
            nombre="lugares"
            opciones={opciones.map((n) => ({ valor: String(n), texto: String(n) }))}
            valor={cantidad}
            onCambio={(v) => setCantidad(v)}
          />
          {mas && <p className="text-sm text-tinta-3">{mas}</p>}
        </div>
        <CampoTexto etiqueta="Ciudad de retiro" nombre="retiro" ayuda={AYUDA_RETIRO} placeholder="Ej.: Pilar" requerido max={80} valor={retiro} onCambio={setRetiro} />
        <CampoTexto etiqueta="Ciudad de entrega" nombre="entrega" max={80} valor={entrega} onCambio={setEntrega} />
        <div className="flex flex-col gap-1">
          <label htmlFor={idDetalle} className="text-base font-medium text-tinta-2">
            ¿Qué autos son? (opcional)
          </label>
          <textarea
            id={idDetalle}
            name="detalle"
            rows={2}
            maxLength={300}
            enterKeyHint="send"
            placeholder="Ej.: Porsche 911 y BMW M3"
            aria-describedby={`${idDetalle}-ayuda`}
            value={detalle}
            onChange={(e) => setDetalle(e.target.value)}
            className={estiloTextarea}
          />
          <p id={`${idDetalle}-ayuda`} className="text-sm text-tinta-3">
            {AYUDA_DETALLE}
          </p>
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        <BotonEnviar />
        <p className="text-sm text-tinta-3">{notaPedido(empresa)}</p>
      </form>
    </details>
  );
}

function CampoTexto({
  etiqueta,
  nombre,
  ayuda,
  placeholder,
  requerido = false,
  max,
  valor,
  onCambio,
}: {
  etiqueta: string;
  nombre: string;
  ayuda?: string;
  placeholder?: string;
  requerido?: boolean;
  max: number;
  valor: string;
  onCambio: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-base font-medium text-tinta-2">
        {etiqueta}
      </label>
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-sm text-tinta-3">
          {ayuda}
        </p>
      )}
      <input
        id={id}
        name={nombre}
        type="text"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        placeholder={placeholder}
        required={requerido}
        maxLength={max}
        autoComplete="off"
        enterKeyHint="next"
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className={estiloCampo}
        // Con el teclado abierto, que el botón «Pedir lugar» quede a la vista
        onFocus={(e) => e.currentTarget.form?.querySelector("button[type=submit]")?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
      />
    </div>
  );
}

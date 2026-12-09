"use client";

import { startTransition, useActionState } from "react";
import { Aviso, Boton, Campo, ErrorFormulario, estiloCampo } from "@/components/ui";
import { crearCliente, type EstadoNuevoCliente } from "../actions";

const TIPOS = [
  ["particular", "Particular"],
  ["concesionaria", "Concesionaria"],
  ["coleccionista", "Coleccionista"],
  ["otro", "Otro"],
] as const;

/**
 * Alta de cliente: nombre y WhatsApp a la vista; tipo y ciudad opcionales. Si el nombre ya existe,
 * pregunta «¿Es el mismo?» antes de crear otro (lo cargado no se pierde).
 */
export function FormularioNuevoCliente({ nombre, whatsapp }: { nombre: string; whatsapp: string }) {
  const [estado, accion, enviando] = useActionState<EstadoNuevoCliente, FormData>(crearCliente, { error: null });
  const duplicado = estado.duplicado;
  return (
    <form
      // Sin `action`: React vaciaría el formulario después de cada envío y, si hay un error, se perdería lo escrito.
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => accion(datos));
      }}
      className="flex flex-col gap-4 rounded-2xl bg-superficie p-4 shadow-sm lg:max-w-2xl lg:p-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Campo etiqueta="Nombre">
          {(a) => <input {...a} name="nombre" required maxLength={120} defaultValue={nombre} autoComplete="off" autoFocus={!nombre} className={estiloCampo} />}
        </Campo>
        <Campo etiqueta="WhatsApp" ayuda="Con característica, sin el 0 ni el 15.">
          {(a) => <input {...a} name="whatsapp" inputMode="tel" maxLength={30} defaultValue={whatsapp} placeholder="11 5555-1234" autoComplete="off" className={estiloCampo} />}
        </Campo>
        <Campo etiqueta="Tipo">
          {(a) => (
            <select {...a} name="tipo" defaultValue="particular" className={estiloCampo}>
              {TIPOS.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Ciudad (opcional)">{(a) => <input {...a} name="ciudad" maxLength={80} autoComplete="off" className={estiloCampo} />}</Campo>
      </div>

      <ErrorFormulario error={estado.error} />
      {duplicado ? (
        <div className="flex flex-col gap-3">
          <Aviso tono="advertencia">
            {duplicado.por === "nombre" ? "Ya tenés un cliente que se llama" : "Ese WhatsApp ya es de"} <strong>{duplicado.nombre}</strong>. ¿Es el mismo?
          </Aviso>
          <div className="flex flex-col gap-2 lg:flex-row lg:justify-end">
            <Boton href={`/clientes/${duplicado.id}`} variante="secundario">
              Sí, ver su ficha
            </Boton>
            <Boton type="submit" name="confirmar" value="1" enviando={enviando}>
              No, es otro: crear igual
            </Boton>
          </div>
        </div>
      ) : (
        <Boton type="submit" enviando={enviando} className="lg:w-48 lg:self-end">
          Guardar
        </Boton>
      )}
    </form>
  );
}

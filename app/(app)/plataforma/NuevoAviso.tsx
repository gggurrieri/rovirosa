"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Aviso, Boton, Campo, estiloCampo, estiloTextarea, Opciones } from "@/components/ui";
import { TONOS_AVISO, type TonoAvisoPlataforma } from "@/lib/avisos";
import { crearAviso, type ResultadoAccion } from "./acciones";

/** Publicar un aviso: para quién, qué dice, qué tan importante es y desde cuándo hasta cuándo. */
export function NuevoAviso({ empresas, desde, hasta }: { empresas: { id: string; nombre: string }[]; desde: string; hasta: string }) {
  const [r, enviar, enviando] = useActionState<ResultadoAccion, FormData>(crearAviso, { error: null });
  const [texto, setTexto] = useState("");
  const [tono, setTono] = useState<TonoAvisoPlataforma>("info");
  // Publicado: se limpia el mensaje para no publicarlo dos veces sin querer (React ya vacía los campos sueltos).
  const [visto, setVisto] = useState(r);
  if (visto !== r) {
    setVisto(r);
    if (r.ok) {
      setTexto("");
      setTono("info");
    }
  }
  return (
    <form action={enviar} aria-label="Nuevo aviso" className="flex flex-col gap-4">
      <Campo etiqueta="Para">
        {(a) => (
          <select name="empresa" defaultValue="" className={estiloCampo} {...a}>
            <option value="">Todas las empresas</option>
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo etiqueta="Mensaje" ayuda={`Corto y claro: lo ven el dueño y la oficina arriba de cada pantalla. ${texto.length}/200`}>
        {(a) => (
          <textarea
            name="texto"
            required
            minLength={3}
            maxLength={200}
            rows={3}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Por ejemplo: el sábado de 22 a 23 h TrakRoad no va a andar por mantenimiento."
            className={estiloTextarea}
            {...a}
          />
        )}
      </Campo>
      <Opciones nombre="tono" etiqueta="Importancia" opciones={TONOS_AVISO} valor={tono} onCambio={(v) => setTono(v)} columnas={3} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo etiqueta="Desde">{(a) => <input type="datetime-local" name="desde" required defaultValue={desde} className={estiloCampo} {...a} />}</Campo>
        <Campo etiqueta="Hasta">{(a) => <input type="datetime-local" name="hasta" required defaultValue={hasta} className={estiloCampo} {...a} />}</Campo>
      </div>
      <p className="-mt-2 text-sm text-tinta-3">Hora argentina. Un aviso dura hasta 60 días.</p>
      {r.error && (
        <Aviso
          tono="error"
          accion={
            r.reautenticar ? (
              <Link href={`/desbloquear?volver=${encodeURIComponent("/plataforma?vista=avisos")}`} className="font-semibold underline">
                Identificarme con Face ID
              </Link>
            ) : undefined
          }
        >
          {r.error}
        </Aviso>
      )}
      {r.ok && <Aviso tono="exito">Aviso publicado.</Aviso>}
      <Boton type="submit" enviando={enviando} className="self-start">
        Publicar aviso
      </Boton>
    </form>
  );
}

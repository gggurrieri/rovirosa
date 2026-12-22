"use client";

import { useEffect, useRef, useState } from "react";
import { anotarEnvioConstancia, guardarContactoCliente } from "@/app/(app)/viajes/[id]/entregar/actions";
import { Boton, claseBoton, ErrorFormulario, estiloCampo } from "@/components/ui";
import { mailCliente, mensajeCliente } from "@/lib/constancias";
import {
  type CanalEnvio,
  cambiosContacto,
  type EnvioConstancia,
  emailValido,
  linkMail,
  linkWhatsAppCliente,
  textoEnvio,
  textoParaCopiar,
  ultimosPorCanal,
  venceAlMandar,
} from "@/lib/envio-constancia";
import { hoyEnArgentina } from "@/lib/formato";

/** Lo que hace falta para mandar una constancia: viene del servidor (nunca del link del chofer). */
export type DatosEnvio = {
  constanciaId: string;
  /** Token del link que se abre (la base anota solo si sigue siendo el vigente). */
  token: string;
  /** Link público de la constancia (PDF), vigente. */
  link: string;
  /** Hasta cuándo anda el link ahora ("AAAA-MM-DD"). */
  vence: string;
  /** Fecha de la entrega ("AAAA-MM-DD"): el link no se estira más de 180 días desde ahí. */
  fecha: string;
  cliente: { id: string; nombre: string; whatsapp: string | null; email: string | null };
};

const NO_ANOTO = "Se abrió, pero no se pudo anotar que la mandaste. Cuando tengas señal tocá «Mandar de nuevo».";

/**
 * Mandarle la constancia al cliente por WhatsApp o mail (en el ✅ de la entrega y en la sección
 * Constancias del viaje). WhatsApp o el mail se abren en el mismo toque (si no, el navegador lo
 * bloquea) y el envío se anota en paralelo, sin esperar. Si falta el contacto, se carga acá mismo.
 */
export function MandarConstancia({
  viajeId,
  numero,
  envio,
  autos,
  empresa,
  remitente,
  envios = [],
  tamano,
  errorEnvios = false,
}: {
  viajeId: string;
  numero: number;
  envio: DatosEnvio;
  autos: string[];
  empresa: string;
  /** Nombre de quien la manda (firma del mail). */
  remitente: string | null;
  /** Envíos anotados (detalle del viaje). */
  envios?: EnvioConstancia[];
  /** «accion» (56 px, el ✅ de la entrega) o «normal» (48 px, el detalle del viaje). */
  tamano: "accion" | "normal";
  /** No se pudieron leer los envíos: se muestra sin estado. */
  errorEnvios?: boolean;
}) {
  const [cliente, setCliente] = useState(envio.cliente);
  const [locales, setLocales] = useState<EnvioConstancia[]>([]);
  const [abriendo, setAbriendo] = useState<CanalEnvio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [copia, setCopia] = useState<"no" | "copiado" | "fallo">("no");
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  const todos = [...locales, ...envios];
  const mandada = todos.length > 0;
  const texto = mensajeCliente({ cliente: cliente.nombre, empresa, autos, link: envio.link });
  const wa = linkWhatsAppCliente(cliente.whatsapp, texto);
  // La misma cuenta que la base al anotar el envío: el mail nunca promete más días de los que hay.
  const mail = mailCliente({ numero, cliente: cliente.nombre, empresa, autos, link: envio.link, vence: venceAlMandar(envio.vence, envio.fecha, hoyEnArgentina()), remitente });
  const hrefMail = linkMail(cliente.email, mail);
  const emailMalo = Boolean(cliente.email?.trim()) && !emailValido(cliente.email);
  const sinContacto = !cliente.whatsapp?.trim() && !cliente.email?.trim();

  function anotar(canal: CanalEnvio, conDestinatario: boolean, abrio = true) {
    setError(null);
    setAbriendo(canal);
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setAbriendo(null), 2000);
    anotarEnvioConstancia(viajeId, envio.constanciaId, canal, conDestinatario, envio.token)
      .then((r) => {
        if (r.error?.startsWith("Ese link ya no sirve")) setError(r.error);
        else if (r.error) setError(abrio ? `Se abrió, pero no se pudo anotar que la mandaste: ${r.error}` : `No se pudo anotar que la mandaste: ${r.error}`);
        else {
          setLocales((l) => [{ canal, enviado_en: new Date().toISOString(), nombre: remitente }, ...l]);
          setCopia("no");
        }
      })
      .catch(() => setError(abrio ? NO_ANOTO : "No se pudo anotar que la mandaste: parece que no hay señal. Probá de nuevo."));
  }

  async function copiar() {
    if (!hrefMail || !cliente.email) return;
    try {
      await navigator.clipboard.writeText(textoParaCopiar(cliente.email, mail));
      setCopia("copiado");
    } catch {
      setCopia("fallo");
    }
  }

  const accion = tamano === "accion";
  // Sin mandar: WhatsApp lleno y mail con borde (mail lleno si no hay WhatsApp que sirva). Ya mandada: los dos con borde.
  const varianteWa = mandada || (wa.estado !== "ok" && hrefMail) ? "secundario" : "exito";
  const varianteMail = mandada ? "secundario" : wa.estado !== "ok" ? "principal" : "secundario";
  const anchoBoton = accion ? "w-full" : "w-full sm:w-auto";
  const deshabilitado = (c: CanalEnvio) => (abriendo === c ? "pointer-events-none opacity-60" : "");

  return (
    <div className="flex flex-col gap-2">
      {(!accion || mandada) && (
        <div className="flex flex-col">
          {errorEnvios ? (
            <p className="text-sm text-tinta-3">No se pudo ver si ya se mandó. Recargá la página.</p>
          ) : mandada ? (
            ultimosPorCanal(todos).map((e) => (
              <p key={e.canal} className="text-sm font-medium text-exito-fuerte">
                {textoEnvio(e)}
              </p>
            ))
          ) : (
            <p className="text-sm font-medium text-advertencia-fuerte">Sin mandar</p>
          )}
        </div>
      )}

      {editando ? (
        <FormularioContacto
          viajeId={viajeId}
          cliente={cliente}
          alGuardar={(c) => {
            setCliente((x) => ({ ...x, ...c }));
            setEditando(false);
          }}
          alCancelar={() => setEditando(false)}
        />
      ) : sinContacto ? (
        <div className="flex flex-col gap-2">
          <p className="text-base break-words text-tinta-2">Para mandársela, falta el WhatsApp o el mail de {cliente.nombre}.</p>
          <Boton tamano={accion ? "accion" : "normal"} ancho onClick={() => setEditando(true)}>
            Cargar WhatsApp o mail del cliente
          </Boton>
        </div>
      ) : (
        <>
          <div className={accion ? "grid gap-2 sm:grid-cols-2" : "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start sm:gap-4"}>
            <div className="flex min-w-0 flex-col gap-1">
              <a
                href={wa.href}
                target="_blank"
                rel="noopener noreferrer"
                data-mandar="whatsapp"
                aria-disabled={abriendo === "whatsapp" || undefined}
                onClick={() => anotar("whatsapp", wa.conDestinatario)}
                className={`${claseBoton({ variante: varianteWa, tamano })} ${anchoBoton} ${deshabilitado("whatsapp")}`}
              >
                {abriendo === "whatsapp" ? (
                  "Abriendo WhatsApp…"
                ) : (
                  <>
                    <span aria-hidden="true">📲</span> {mandada ? "Mandar de nuevo por WhatsApp" : "Mandar por WhatsApp"}
                    <span className="sr-only"> (se abre WhatsApp)</span>
                  </>
                )}
              </a>
              {wa.estado === "ok" ? (
                <p className="text-sm break-words text-tinta-2">a {cliente.whatsapp}</p>
              ) : (
                <p className="text-sm text-tinta-2">
                  {wa.estado === "invalido" ? "El WhatsApp cargado no parece válido: elegí el contacto en WhatsApp." : "Sin número cargado: elegí el contacto en WhatsApp."}{" "}
                  <button type="button" onClick={() => setEditando(true)} className="inline-flex min-h-toque items-center font-medium text-primario underline">
                    {wa.estado === "invalido" ? "Corregir" : "Cargar el número"}
                  </button>
                </p>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              {hrefMail ? (
                <>
                  {/* Sin _blank: si no, algunos navegadores dejan una pestaña en blanco */}
                  <a
                    href={hrefMail}
                    data-mandar="mail"
                    aria-disabled={abriendo === "mail" || undefined}
                    onClick={() => anotar("mail", true)}
                    className={`${claseBoton({ variante: varianteMail, tamano })} ${anchoBoton} ${deshabilitado("mail")}`}
                  >
                    {abriendo === "mail" ? (
                      "Abriendo el mail…"
                    ) : (
                      <>
                        <span aria-hidden="true">✉️</span> {mandada ? "Mandar de nuevo por mail" : "Mandar por mail"}
                        <span className="sr-only"> (se abre tu app de mail)</span>
                      </>
                    )}
                  </a>
                  <p className="text-sm break-all text-tinta-2">a {cliente.email}</p>
                </>
              ) : (
                <p className="text-sm text-tinta-2">
                  {emailMalo ? "El mail cargado no parece válido · " : "Sin mail cargado · "}
                  <button type="button" onClick={() => setEditando(true)} className="inline-flex min-h-toque items-center font-medium text-primario underline">
                    {emailMalo ? "Corregir" : "Cargar el mail"}
                  </button>
                </p>
              )}
            </div>
          </div>
          {hrefMail && (
            <div className="flex flex-col gap-1">
              <Boton variante="texto" tamano="compacto" className="-ml-3 self-start" onClick={copiar}>
                Copiar el mail para pegarlo
              </Boton>
              <div aria-live="polite" className="flex flex-col gap-1 empty:hidden">
                {copia === "copiado" && <p className="text-sm text-tinta-2">Copiado. Pegalo en tu mail (Gmail, Outlook…).</p>}
                {copia === "fallo" && <TextoACopiar texto={textoParaCopiar(cliente.email ?? "", mail)} />}
              </div>
              {copia !== "no" && (
                <Boton variante="texto" tamano="compacto" className="-ml-3 self-start" onClick={() => anotar("mail", true, false)}>
                  Ya la mandé
                </Boton>
              )}
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}

/** Si el portapapeles no anda: el texto en un recuadro de solo lectura, ya seleccionado. */
function TextoACopiar({ texto }: { texto: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <>
      <p className="text-sm text-tinta-2">No se pudo copiar solo: copialo de acá y pegalo en tu mail.</p>
      <textarea ref={ref} readOnly rows={8} value={texto} aria-label="Mail para copiar" className={`${estiloCampo} py-2 text-sm`} />
    </>
  );
}

/** El formulario corto: WhatsApp y mail, que se guardan en la ficha del cliente. */
function FormularioContacto({
  viajeId,
  cliente,
  alGuardar,
  alCancelar,
}: {
  viajeId: string;
  cliente: DatosEnvio["cliente"];
  alGuardar: (c: { whatsapp: string | null; email: string | null }) => void;
  alCancelar: () => void;
}) {
  const [whatsapp, setWhatsapp] = useState(cliente.whatsapp ?? "");
  const [email, setEmail] = useState(cliente.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const centrar = (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" });

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const v = cambiosContacto({ whatsapp, email, whatsappAntes: cliente.whatsapp, emailAntes: cliente.email });
    if ("error" in v) {
      setError(v.error);
      return;
    }
    if (v.cambios.whatsapp === undefined && v.cambios.email === undefined) {
      alGuardar({ whatsapp: v.whatsapp, email: v.email });
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await guardarContactoCliente(viajeId, cliente.id, { whatsapp, email, whatsappAntes: cliente.whatsapp, emailAntes: cliente.email });
      if (r.error !== null) setError(r.error);
      else alGuardar({ whatsapp: r.whatsapp, email: r.email });
    } catch {
      setError("No se pudo guardar: parece que no hay señal. Lo que escribiste sigue acá, probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} noValidate aria-label={`WhatsApp o mail de ${cliente.nombre}`} className="flex flex-col gap-3 rounded-control bg-superficie p-3">
      <label className="flex flex-col gap-1">
        <span className="text-base font-medium text-tinta-2">WhatsApp</span>
        <input
          type="tel"
          name="whatsapp"
          inputMode="tel"
          autoComplete="tel"
          enterKeyHint="next"
          maxLength={30}
          placeholder="11 5555 1234"
          value={whatsapp}
          onChange={(e) => setWhatsapp(e.target.value)}
          onFocus={centrar}
          className={estiloCampo}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-base font-medium text-tinta-2">Mail</span>
        <input
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          enterKeyHint="done"
          maxLength={254}
          placeholder="nombre@empresa.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onFocus={centrar}
          className={estiloCampo}
        />
      </label>
      <p className="text-sm break-words text-tinta-3">Se guarda en la ficha de {cliente.nombre}. Si dejás un campo vacío, se borra de la ficha.</p>
      <ErrorFormulario error={error} />
      <Boton type="submit" ancho enviando={guardando} textoEnviando="Guardando…">
        Guardar
      </Boton>
      <Boton variante="texto" className="text-tinta-3" onClick={alCancelar}>
        Cancelar
      </Boton>
    </form>
  );
}

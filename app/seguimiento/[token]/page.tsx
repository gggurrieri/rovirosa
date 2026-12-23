import type { Metadata } from "next";
import { Chip, claseBoton, EstadoVacio, Tarjeta } from "@/components/ui";
import { hoyEnArgentina } from "@/lib/formato";
import {
  bajadaSalidas,
  chipLugares,
  diaTitulo,
  ERROR_SALIDAS,
  type PedidoPublico,
  recorridoSalida,
  type SalidaPublica,
  type SalidasPublicas,
  tarjetaPedido,
  tituloSalidas,
  vacioSalidas,
  vacioSalidasAyuda,
} from "@/lib/salidas";
import {
  type AutoSeguimiento,
  botonContacto,
  ENTREGADOS_VISIBLES,
  LINK_NO_DISPONIBLE,
  PEDI_UNO_NUEVO,
  type Seguimiento,
  separarAutos,
  tarjetaAuto,
  textoActualizado,
  textoEnCamino,
  textoSinContacto,
  tituloEntregados,
} from "@/lib/seguimiento";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";
import { PedirLugar } from "./PedirLugar";

// Título y vista previa genéricos: WhatsApp los muestra en el chat (sin cliente, patentes ni empresa).
export const metadata: Metadata = {
  title: "Seguimiento de tus autos · TrakRoad",
  description: "Dónde está cada auto y la fecha estimada de entrega.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/**
 * Link de seguimiento del cliente: sin usuario, uno por cliente. Lo que sale lo decide la base
 * (seguimiento_publico): sin precios, cobros, chofer, unidad, número de viaje ni direcciones.
 * Se arma en el servidor y no depende de JavaScript. Con «Próximas salidas» prendida (entrega 4),
 * suma las salidas con lugar y los pedidos de lugar del cliente (salidas_publicas: solo día,
 * ciudades y lugares).
 */
export default async function SeguimientoCliente({ params }: PageProps<"/seguimiento/[token]">) {
  const { token } = await params;
  const valido = TOKEN_SECRETO.test(token);
  const [resultado, salidas] = valido ? await Promise.all([leer(token), leerSalidas(token)]) : [null, null];

  if (resultado === "error") {
    return (
      <Columna>
        <div className="flex min-h-[70dvh] flex-col justify-center gap-3 text-center">
          <p className="text-5xl" aria-hidden="true">
            🔌
          </p>
          <h1 className="text-2xl font-bold">No pudimos cargar tus autos.</h1>
          <p className="text-base text-tinta-3">Probá de nuevo en un rato.</p>
          <a href="" className={`${claseBoton({ variante: "principal", tamano: "accion" })} mt-2 w-full`}>
            Probar de nuevo
          </a>
        </div>
      </Columna>
    );
  }
  // Inexistente, anulado, vencido o cliente desactivado: el mismo mensaje (la base devuelve lo mismo).
  if (!resultado) {
    return (
      <Columna>
        <div className="flex min-h-[70dvh] flex-col justify-center gap-3 text-center">
          <p className="text-5xl" aria-hidden="true">
            🔗
          </p>
          <h1 className="text-2xl font-bold">{LINK_NO_DISPONIBLE}</h1>
          <p className="text-base text-tinta-3">{PEDI_UNO_NUEVO}</p>
        </div>
      </Columna>
    );
  }

  const s = resultado;
  const hoy = hoyEnArgentina();
  const contacto = botonContacto(s.empresa, s.whatsapp);
  const { enCamino, entregados } = separarAutos(s.autos);
  const visibles = entregados.slice(0, ENTREGADOS_VISIBLES);
  const resto = entregados.slice(ENTREGADOS_VISIBLES);
  // Las salidas solo se ven con la función prendida; si fallan, los autos se siguen viendo.
  const conSalidas = salidas === "error" || (salidas !== null && salidas.activa);
  const pedidos = salidas && salidas !== "error" ? salidas.pedidos : [];

  return (
    <Columna>
      <header>
        <p className="text-base font-semibold break-words text-tinta-2">{s.empresa}</p>
        <h1 className="mt-1 text-2xl font-bold">Seguimiento de tus autos</h1>
        <p className="mt-1 text-sm text-tinta-3">{textoActualizado(new Date())}</p>
        {conSalidas && enCamino.length > 0 && (
          <a href="#proximas-salidas" className="mt-2 inline-flex min-h-toque items-center text-base font-medium text-primario underline-offset-4 active:underline">
            Ver próximas salidas ↓
          </a>
        )}
      </header>

      {contacto && (
        <a href={contacto.href} rel="noopener noreferrer" className={`${claseBoton({ variante: "exito", tamano: "accion" })} w-full`}>
          <span aria-hidden="true">📲</span> {contacto.texto}
          <span className="sr-only"> (se abre WhatsApp)</span>
        </a>
      )}

      {pedidos.length > 0 && (
        <section aria-labelledby="pedidos-lugar" className="flex flex-col gap-3">
          <h2 id="pedidos-lugar" className="text-lg font-semibold">
            Tus pedidos de lugar
          </h2>
          {pedidos.map((p, n) => (
            <TarjetaPedido key={`p${n}`} pedido={p} empresa={s.empresa} hoy={hoy} />
          ))}
        </section>
      )}

      {s.autos.length === 0 ? (
        <EstadoVacio
          icono="🚚"
          texto={
            <>
              <span className="block font-semibold text-tinta">No tenés autos en viaje ahora.</span>
              <span className="mt-1 block">Cuando {s.empresa} cargue un viaje con tus autos, lo vas a ver acá. Guardá este link.</span>
            </>
          }
        />
      ) : (
        enCamino.length > 0 && (
          <section aria-labelledby="en-camino" className="flex flex-col gap-3">
            <h2 id="en-camino" className="text-lg font-semibold">
              {textoEnCamino(enCamino.length)}
            </h2>
            {enCamino.map((a, n) => (
              <TarjetaSeguimiento key={`c${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
            ))}
          </section>
        )
      )}

      {conSalidas && (
        <SeccionSalidas token={token} salidas={salidas === "error" ? "error" : salidas} empresa={s.empresa} hoy={hoy} contacto={contacto} />
      )}

      {entregados.length > 0 && (
        <section aria-labelledby="entregados" className="flex flex-col gap-3">
          <h2 id="entregados" className="text-lg font-semibold">
            {tituloEntregados(s.dias)}
          </h2>
          {visibles.map((a, n) => (
            <TarjetaSeguimiento key={`e${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
          ))}
          {resto.length > 0 && (
            <details className="group flex flex-col gap-3">
              <summary className="flex min-h-toque cursor-pointer items-center justify-center rounded-control border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta group-open:mb-3">
                Ver {resto.length} {resto.length === 1 ? "entregado" : "entregados"} más
              </summary>
              <div className="flex flex-col gap-3">
                {resto.map((a, n) => (
                  <TarjetaSeguimiento key={`r${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
                ))}
              </div>
            </details>
          )}
        </section>
      )}
      {s.mas && <p className="text-sm text-tinta-3">Hay más autos de los que entran acá. Si buscás uno en particular, escribile a {s.empresa}.</p>}

      <footer className="mt-4 flex flex-col gap-1 text-center text-sm text-tinta-3">
        {!contacto && <p className="break-words">{textoSinContacto(s.empresa)}</p>}
        <p>Hecho con TrakRoad</p>
      </footer>
    </Columna>
  );
}

function Columna({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-10">{children}</main>;
}

function TarjetaSeguimiento({ auto, hoy, empresa, conWhatsApp }: { auto: AutoSeguimiento; hoy: string; empresa: string; conWhatsApp: boolean }) {
  const t = tarjetaAuto(auto, hoy, empresa, conWhatsApp);
  return (
    <Tarjeta acento={t.acento} data-auto-seguimiento>
      <h3 className="text-lg font-semibold break-words">{t.titulo}</h3>
      {t.identificacion && <p className="text-sm font-medium break-all text-tinta-2">{t.identificacion}</p>}
      <p className="mt-2">
        <Chip tono={t.chip.tono}>{t.chip.texto}</Chip>
      </p>
      {t.recorrido && <p className="mt-2 text-base break-words">{t.recorrido}</p>}
      {t.fecha && <p className="text-base text-tinta-2">{t.fecha}</p>}
      {t.aclaracion && <p className="text-sm text-tinta-3">Es estimada: si cambia, te avisamos.</p>}
      {auto.constancia && (
        <a href={`/constancia/${auto.constancia}`} rel="noopener noreferrer" className="mt-1 inline-flex min-h-toque items-center text-base font-medium text-primario underline-offset-4 active:underline">
          <span aria-hidden="true">📄</span>&nbsp;Ver constancia de entrega
        </a>
      )}
    </Tarjeta>
  );
}

function TarjetaPedido({ pedido, empresa, hoy }: { pedido: PedidoPublico; empresa: string; hoy: string }) {
  const t = tarjetaPedido(pedido, empresa, hoy);
  return (
    <Tarjeta data-pedido-lugar>
      <p className="text-base font-semibold break-words">{t.titulo}</p>
      <p className="mt-2">
        <Chip tono={t.chip.tono}>{t.chip.texto}</Chip>
      </p>
      {t.cambio && <p className="mt-2 text-base font-medium text-advertencia-fuerte">{t.cambio}</p>}
      <p className="mt-1 text-base text-tinta-2">{t.texto}</p>
    </Tarjeta>
  );
}

function SeccionSalidas({
  token,
  salidas,
  empresa,
  hoy,
  contacto,
}: {
  token: string;
  salidas: SalidasPublicas | "error" | null;
  empresa: string;
  hoy: string;
  contacto: { texto: string; href: string } | null;
}) {
  return (
    <section id="proximas-salidas" aria-labelledby="titulo-salidas" className="flex scroll-mt-4 flex-col gap-3">
      <div>
        <h2 id="titulo-salidas" className="text-lg font-semibold">
          {tituloSalidas}
        </h2>
        {salidas && salidas !== "error" && <p className="text-base text-tinta-2">{bajadaSalidas(salidas.horizonte, empresa)}</p>}
      </div>
      {salidas === "error" || !salidas ? (
        <Tarjeta>
          <p className="text-base text-tinta-2">{ERROR_SALIDAS}</p>
          <a href="" className={`${claseBoton({ variante: "secundario" })} mt-3 w-full`}>
            Probar de nuevo
          </a>
        </Tarjeta>
      ) : salidas.salidas.length === 0 ? (
        <EstadoVacio
          icono="🗓️"
          texto={
            <>
              <span className="block font-semibold text-tinta">{vacioSalidas(salidas.horizonte)}</span>
              <span className="mt-1 block">{vacioSalidasAyuda(empresa)}</span>
            </>
          }
          accion={
            contacto ? (
              <a href={contacto.href} rel="noopener noreferrer" className={`${claseBoton({ variante: "exito" })} w-full`}>
                <span aria-hidden="true">📲</span> {contacto.texto}
              </a>
            ) : undefined
          }
        />
      ) : (
        salidas.salidas.map((x) => <TarjetaSalida key={x.clave} salida={x} token={token} empresa={empresa} hoy={hoy} />)
      )}
    </section>
  );
}

function TarjetaSalida({ salida, token, empresa, hoy }: { salida: SalidaPublica; token: string; empresa: string; hoy: string }) {
  const chip = chipLugares(salida.lugares);
  return (
    <Tarjeta data-salida>
      <h3 className="text-lg font-semibold">{diaTitulo(salida.salida, hoy)}</h3>
      <p className="text-base break-words">{recorridoSalida(salida.origen, salida.destino)}</p>
      <p className="mt-2">
        <Chip tono={chip.tono}>{chip.texto}</Chip>
      </p>
      <PedirLugar
        token={token}
        clave={salida.clave}
        envio={crypto.randomUUID()}
        lugares={salida.lugares}
        destino={salida.destino}
        empresa={empresa}
        hoy={hoy}
        yaPediste={salida.ya_pediste}
      />
    </Tarjeta>
  );
}

async function leerSalidas(token: string): Promise<SalidasPublicas | null | "error"> {
  const { data, error } = await crearClienteAnonimo().rpc("salidas_publicas", { p_token: token });
  if (error) {
    console.error("[salidas]", error.message);
    return "error";
  }
  return (data as SalidasPublicas | null) ?? null;
}

async function leer(token: string): Promise<Seguimiento | null | "error"> {
  const { data, error } = await crearClienteAnonimo().rpc("seguimiento_publico", { p_token: token });
  if (error) {
    console.error("[seguimiento]", error.message);
    return "error";
  }
  return (data as Seguimiento | null) ?? null;
}

import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { ChipEstado } from "@/components/ChipEstado";
import { Montos } from "@/components/Montos";
import {
  Aviso,
  BarraAcciones,
  Boton,
  Campo,
  Chip,
  EncabezadoPagina,
  Esqueleto,
  EstadoVacio,
  estiloCampo,
  estiloTextarea,
  ListaDatos,
  Opciones,
  Tarjeta,
} from "@/components/ui";

export const metadata: Metadata = { title: "Sistema de diseño · TrakRoad" };

const COLORES = [
  ["primario", "#0369a1", "Acción principal, links"],
  ["primario-fuerte", "#075985", "Botón apretado, texto sobre suave"],
  ["primario-suave", "#e0f2fe", "Fondo de info"],
  ["acento", "#f47230", "Solo decorativo (punto del ícono)"],
  ["acento-texto", "#c2410c", "Acento como texto"],
  ["exito", "#047857", "Confirmar, cobrado, entregado"],
  ["peligro", "#b91c1c", "Vencido, anular, errores"],
  ["advertencia", "#b45309", "1.er recordatorio, en retiro"],
  ["tinta", "#0f172a", "Texto principal"],
  ["tinta-3", "#475569", "Texto secundario (el gris más claro)"],
  ["borde-campo", "#64748b", "Borde de los campos (3:1)"],
  ["fondo", "#f1f5f9", "Fondo de la app"],
] as const;

/** Catálogo del sistema de diseño de TrakRoad: para revisar con producto y desarrollo. */
export default async function Diseno() {
  await exigirApp();
  return (
    <div className="flex flex-col gap-8 lg:max-w-4xl">
      <EncabezadoPagina volver={{ href: "/mas", texto: "Más" }} titulo="Sistema de diseño" />
      <p className="-mt-6 text-base text-tinta-3">
        Piezas de TrakRoad (<code>components/ui</code>). Reglas: toques de 44 px o más, acción principal de 56 px en el celular, texto con contraste 4,5:1.
      </p>

      <Seccion titulo="Colores (por rol)">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {COLORES.map(([nombre, hex, uso]) => (
            <li key={nombre} className="flex flex-col gap-1">
              <span className="h-12 rounded-control border border-borde" style={{ background: hex }} />
              <span className="text-sm font-semibold">{nombre}</span>
              <span className="text-sm text-tinta-3">
                {hex} · {uso}
              </span>
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion titulo="Tipografía">
        <p className="text-2xl font-bold">Título de página · 24</p>
        <p className="text-lg font-semibold">Destacado y títulos de sección · 18</p>
        <p className="text-base">Cuerpo: todo el texto de lectura · 16</p>
        <p className="text-sm text-tinta-3">Chico: ayudas y datos secundarios · 14</p>
        <p className="text-[1.75rem] font-bold tabular-nums">
          <Montos montos={{ ARS: 870000000 }} />
        </p>
      </Seccion>

      <Seccion titulo="Botones">
        <div className="flex flex-wrap items-center gap-3">
          <Boton>Principal</Boton>
          <Boton variante="exito">Éxito</Boton>
          <Boton variante="secundario">Secundario</Boton>
          <Boton variante="peligro">Peligro</Boton>
          <Boton variante="texto">Texto</Boton>
          <Boton enviando>Guardar</Boton>
          <Boton disabled>Desactivado</Boton>
        </div>
        <div className="flex flex-col gap-2 lg:w-96">
          <Boton tamano="accion" ancho>
            ✍️ Acción principal en el celular (56 px)
          </Boton>
          <Boton tamano="compacto" variante="secundario">
            Compacto (44 px)
          </Boton>
        </div>
      </Seccion>

      <Seccion titulo="Campos">
        <div className="grid gap-4 lg:grid-cols-2">
          <Campo etiqueta="Nombre y apellido" ayuda="Como figura en el DNI">
            {(a) => <input {...a} className={estiloCampo} defaultValue="Juan Pérez" />}
          </Campo>
          <Campo etiqueta="DNI" error="Revisá el DNI: son 7 u 8 números.">
            {(a) => <input {...a} className={estiloCampo} inputMode="numeric" defaultValue="301234" />}
          </Campo>
          <Campo etiqueta="Unidad">
            {(a) => (
              <select {...a} className={estiloCampo} defaultValue="m1">
                <option value="m1">Mosquito 1</option>
                <option value="m2">Mosquito 2</option>
              </select>
            )}
          </Campo>
          <Campo etiqueta="Observaciones (opcional)">{(a) => <textarea {...a} className={estiloTextarea} rows={2} />}</Campo>
        </div>
        <Opciones
          nombre="moneda-demo"
          etiqueta="Opciones"
          opciones={[
            { valor: "ARS", texto: "Pesos" },
            { valor: "USD", texto: "Dólares" },
          ]}
        />
      </Seccion>

      <Seccion titulo="Chips de estado">
        <div className="flex flex-wrap gap-2">
          {(["programado", "en_retiro", "en_viaje", "entregado", "cerrado", "reprogramado", "cancelado"] as const).map((e) => (
            <ChipEstado key={e} estado={e} />
          ))}
          <Chip tono="advertencia">1.er recordatorio</Chip>
          <Chip tono="peligro">Vencido</Chip>
        </div>
      </Seccion>

      <Seccion titulo="Avisos">
        <Aviso>Pago registrado. Los saldos ya están actualizados.</Aviso>
        <Aviso tono="error">No se pudo guardar: parece que no hay señal.</Aviso>
        <Aviso tono="advertencia">El link para el cliente venció.</Aviso>
        <Aviso tono="info" accion={<Boton variante="texto" tamano="compacto">Deshacer</Boton>}>
          Auto entregado (1 de 2).
        </Aviso>
      </Seccion>

      <Seccion titulo="Tarjetas y datos">
        <div className="grid gap-3 lg:grid-cols-2">
          <Tarjeta acento="peligro">
            <p className="text-lg font-semibold">Concesionaria Norte</p>
            <ListaDatos
              columnas={3}
              datos={[
                { titulo: "Precio", valor: <Montos montos={{ ARS: 140000000 }} /> },
                { titulo: "Cobrado", valor: <Montos montos={{ ARS: 0 }} /> },
                { titulo: "Saldo", valor: <Montos montos={{ ARS: 140000000 }} />, destacado: true },
              ]}
            />
          </Tarjeta>
          <Tarjeta>
            <ListaDatos
              datos={[
                { titulo: "Facturado", valor: "$ 22.250.000" },
                { titulo: "Cobrado", valor: "$ 13.550.000" },
                { titulo: "Recuperado", valor: "$ 0" },
              ]}
            />
          </Tarjeta>
        </div>
      </Seccion>

      <Seccion titulo="Estado vacío y carga">
        <EstadoVacio icono="🚚" texto="Todavía no hay viajes cargados. Cargá el primero y aparece acá." accion={<Boton href="/viajes/nuevo">Nuevo viaje</Boton>} />
        <Esqueleto filas={1} alto="h-16" />
      </Seccion>

      <Seccion titulo="Barra de acciones (formularios largos)">
        <BarraAcciones resumen={<span>2 autos · $ 2.800.000</span>}>
          <Boton variante="secundario">Cancelar</Boton>
          <Boton tamano="accion">Guardar viaje</Boton>
        </BarraAcciones>
      </Seccion>
    </div>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-label={titulo}>
      <h2 className="text-lg font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}

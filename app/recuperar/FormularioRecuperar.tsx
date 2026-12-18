"use client";

import { Boton, estiloCampo } from "@/components/ui";
import { bandejaDeEntrada } from "@/lib/usuarios";
import Link from "next/link";
import { useActionState, useState } from "react";
import { type EstadoRecuperar, pedirRecuperacion } from "./actions";

const inicial: EstadoRecuperar = { error: null, email: "", enviado: false };

const AVISO_VENCIDO = {
  link: "Ese link ya no sirve: vence a la hora y se usa una sola vez. Si pediste más de uno, solo sirve el último. Pedí uno nuevo acá.",
  tiempo: "Pasaron más de 15 minutos desde que abriste el link. Pedí uno nuevo acá y elegí la contraseña apenas lo abras.",
};

export function FormularioRecuperar({ vencido }: { vencido: "link" | "tiempo" | null }) {
  const [estado, accion, enviando] = useActionState(pedirRecuperacion, inicial);
  const [corregido, setCorregido] = useState<EstadoRecuperar | null>(null);

  if (estado.enviado && estado !== corregido) return <RevisaTuEmail email={estado.email} corregir={() => setCorregido(estado)} />;

  return (
    <>
      <h1 className="text-3xl font-bold text-tinta">¿Olvidaste tu contraseña?</h1>
      <p className="mt-2 mb-8 text-lg text-tinta-3">Escribí tu email y te mandamos un link para elegir una nueva.</p>
      {vencido && (
        <p role="status" className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
          {AVISO_VENCIDO[vencido]}
        </p>
      )}
      <form action={accion} className="flex flex-col gap-5" noValidate>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium text-tinta-2">Email</span>
          <input name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required defaultValue={estado.email} className={estiloCampo} />
        </label>
        {estado.error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
            {estado.error}
          </p>
        )}
        <Boton type="submit" tamano="accion" ancho enviando={enviando} textoEnviando="Mandando…">
          Mandarme el link
        </Boton>
        <Link href="/login" className="flex min-h-11 items-center justify-center text-base font-medium text-tinta-3">
          Me acordé: entrar
        </Link>
      </form>
    </>
  );
}

const PASOS = [
  "Abrí el mail que te mandamos. Llega en uno o dos minutos.",
  "Tocá «Elegir mi contraseña nueva». Si te llegó más de uno, usá el último.",
  "Elegí tu contraseña nueva y listo.",
];

/** Igual exista o no el email, se muestra lo mismo (nadie puede averiguar quién tiene usuario). */
function RevisaTuEmail({ email, corregir }: { email: string; corregir: () => void }) {
  const bandeja = bandejaDeEntrada(email);
  return (
    <section role="status" aria-labelledby="titulo-revisa" className="flex flex-col">
      <h1 id="titulo-revisa" className="text-3xl font-bold text-tinta">
        Revisá tu email
      </h1>
      <p className="mt-3 text-lg text-tinta-3">Si ese email tiene usuario en TrakRoad, le mandamos un link para elegir una contraseña nueva:</p>
      <p className="mt-2 rounded-xl border border-borde bg-superficie px-4 py-3 text-lg font-semibold text-tinta [overflow-wrap:anywhere]">{email}</p>
      <ol className="mt-8 flex flex-col gap-4">
        {PASOS.map((paso, i) => (
          <li key={i} className="flex items-start gap-3 text-base text-tinta-2">
            <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primario text-sm font-semibold text-white">
              {i + 1}
            </span>
            <span className="pt-0.5">{paso}</span>
          </li>
        ))}
      </ol>
      {bandeja && (
        <div className="mt-8">
          <Boton href={bandeja.url} externo tamano="accion" ancho>
            Abrir {bandeja.nombre}
          </Boton>
        </div>
      )}
      <div className="mt-8 flex flex-col gap-1 border-t border-borde pt-5 text-base text-tinta-3">
        <p>¿No llegó? Buscalo en Spam o Promociones. Si tampoco está, puede que ese email no tenga usuario: probá con otro.</p>
        <button type="button" onClick={corregir} className="flex min-h-11 items-center self-start font-medium text-primario">
          ¿Escribiste mal el email? Corregilo
        </button>
      </div>
    </section>
  );
}

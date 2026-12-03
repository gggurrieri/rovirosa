"use client";

import { Boton, estiloCampo } from "@/components/ui";
import { bandejaDeEntrada } from "@/lib/usuarios";
import Link from "next/link";
import { useActionState, useState } from "react";
import { type EstadoRegistro, registrarse } from "./actions";

const inicial: EstadoRegistro = { error: null, email: "", enviado: false };
const campo = estiloCampo;

export function FormularioRegistro() {
  const [estado, accion, enviando] = useActionState(registrarse, inicial);
  // "Corregir el email" vuelve al formulario solo para ese envío: uno nuevo muestra su propio aviso.
  const [corregido, setCorregido] = useState<EstadoRegistro | null>(null);

  if (estado.enviado && estado !== corregido) {
    return <RevisaTuEmail email={estado.email} corregir={() => setCorregido(estado)} />;
  }

  return (
    <>
      <h1 className="text-3xl font-bold text-tinta">Crear tu usuario</h1>
      <p className="mt-2 mb-8 text-lg text-tinta-3">Si te invitaron, creá tu usuario con el email de la invitación.</p>
      <form action={accion} className="flex flex-col gap-5" noValidate>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium text-tinta-2">Email (el mismo con el que te invitaron)</span>
          <input name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required defaultValue={estado.email} className={campo} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium text-tinta-2">Contraseña (mínimo 8 caracteres)</span>
          <input name="password" type="password" autoComplete="new-password" minLength={8} required className={campo} />
        </label>
        {estado.error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
            {estado.error}
          </p>
        )}
        <Boton type="submit" tamano="accion" ancho enviando={enviando} textoEnviando="Creando…">
          Crear mi usuario
        </Boton>
        <Link href="/login" className="flex min-h-11 items-center justify-center text-base font-medium text-tinta-3">
          Ya tengo usuario
        </Link>
      </form>
    </>
  );
}

const PASOS = ["Abrí el mail “Confirm Your Signup”. Llega en uno o dos minutos.", "Tocá el link para confirmar tu email.", "Volvé y entrá con tu email y contraseña."];

/** Después de crear el usuario: una sola tarea en pantalla, ir al mail y confirmar. */
function RevisaTuEmail({ email, corregir }: { email: string; corregir: () => void }) {
  const bandeja = bandejaDeEntrada(email);
  return (
    <section role="status" aria-labelledby="titulo-revisa" className="flex flex-col">
      <span aria-hidden className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-primario-suave text-primario">
        <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      </span>
      <h1 id="titulo-revisa" className="text-3xl font-bold text-tinta">
        Revisá tu email
      </h1>
      <p className="mt-3 text-lg text-tinta-3">Te mandamos un link para confirmar tu usuario a</p>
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

      <div className="mt-8 flex flex-col gap-3">
        {bandeja && (
          <Boton href={bandeja.url} externo tamano="accion" ancho>
            Abrir {bandeja.nombre}
          </Boton>
        )}
        <Boton href="/login" variante={bandeja ? "secundario" : "principal"} tamano="accion" ancho>
          Ya confirmé: entrar
        </Boton>
      </div>

      <div className="mt-8 flex flex-col gap-1 border-t border-borde pt-5 text-base text-tinta-3">
        <p>¿No llegó? Buscalo en Spam o Promociones.</p>
        <button type="button" onClick={corregir} className="flex min-h-11 items-center self-start font-medium text-primario">
          ¿Escribiste mal el email? Corregilo
        </button>
      </div>
    </section>
  );
}

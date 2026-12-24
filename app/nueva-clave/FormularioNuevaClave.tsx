"use client";

import { Boton, estiloCampo } from "@/components/ui";
import { useActionState, useState } from "react";
import { type EstadoNuevaClave, guardarNuevaClave } from "./actions";

const inicial: EstadoNuevaClave = { error: null };

export function FormularioNuevaClave({ email }: { email: string }) {
  const [estado, accion, enviando] = useActionState(guardarNuevaClave, inicial);
  const [ver, setVer] = useState(false);
  const tipo = ver ? "text" : "password";

  return (
    <>
      <h1 className="text-3xl font-bold text-tinta">Elegí tu contraseña nueva</h1>
      <p className="mt-2 mb-8 text-lg text-tinta-3 [overflow-wrap:anywhere]">Para {email}</p>
      <form action={accion} className="flex flex-col gap-5" noValidate>
        {/* El email oculto ayuda a que el celular guarde la contraseña nueva para la cuenta correcta */}
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium text-tinta-2">Contraseña nueva (mínimo 10 caracteres)</span>
          <input name="password" type={tipo} autoComplete="new-password" minLength={10} required autoFocus className={estiloCampo} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium text-tinta-2">Repetila</span>
          <input name="repetir" type={tipo} autoComplete="new-password" minLength={10} required className={estiloCampo} />
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base text-tinta-2">
          <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} className="size-5" />
          Mostrar contraseña
        </label>
        {estado.error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
            {estado.error}
          </p>
        )}
        <Boton type="submit" tamano="accion" ancho enviando={enviando} textoEnviando="Guardando…">
          Guardar contraseña nueva
        </Boton>
      </form>
    </>
  );
}

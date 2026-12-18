// Destino del link del mail «Elegí una contraseña nueva». Acepta las dos formas en que Supabase
// arma el link:
// - token_hash (plantilla supabase/plantillas/recuperar-clave.html): sirve en cualquier dispositivo.
// - code (plantilla por defecto): solo en el mismo navegador donde se pidió el mail.
// El GET no usa el link: lleva a «Continuar» (/recuperar/continuar), y recién el toque (POST) lo
// usa. Así los antivirus del mail, que abren los links antes que la persona, no lo gastan.
// Si sale bien, hay una sesión «de recuperación» que solo sirve para elegir la contraseña en
// /nueva-clave durante 15 minutos. Si no, se ofrece pedir un link nuevo.
import { NextResponse } from "next/server";
import { mismoOrigen } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

const CAMPOS = ["token_hash", "type", "code"] as const;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const destino = new URL("/recuperar/continuar", url);
  for (const c of CAMPOS) {
    const v = url.searchParams.get(c);
    if (v) destino.searchParams.set(c, v.slice(0, 200));
  }
  return NextResponse.redirect(destino);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const vencido = NextResponse.redirect(new URL("/recuperar?vencido=link", url), 303);
  // Solo desde nuestra propia pantalla «Continuar» (otro sitio no puede meter a alguien en una cuenta ajena).
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return vencido;
  const datos = await request.formData();
  const tokenHash = String(datos.get("token_hash") ?? "");
  const codigo = String(datos.get("code") ?? "");
  const supabase = await crearClienteServidor();

  let ok = false;
  if (tokenHash && datos.get("type") === "recovery") {
    ok = !(await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error;
  } else if (codigo) {
    ok = !(await supabase.auth.exchangeCodeForSession(codigo)).error;
  }
  return ok ? NextResponse.redirect(new URL("/nueva-clave", url), 303) : vencido;
}

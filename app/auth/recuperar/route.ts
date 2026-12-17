// Destino del link del mail «Elegí una contraseña nueva». Acepta las dos formas en que Supabase
// arma el link:
// - token_hash (plantilla del mail con {{ .TokenHash }}): sirve abierto en cualquier dispositivo.
// - code (plantilla por defecto): solo en el mismo navegador donde se pidió el mail.
// Si sale bien, hay una sesión «de recuperación» que solo sirve para elegir la contraseña en
// /nueva-clave durante 15 minutos. Si no, se ofrece pedir un link nuevo.
import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const codigo = url.searchParams.get("code");
  const supabase = await crearClienteServidor();

  let ok = false;
  if (tokenHash && url.searchParams.get("type") === "recovery") {
    ok = !(await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error;
  } else if (codigo) {
    ok = !(await supabase.auth.exchangeCodeForSession(codigo)).error;
  }
  return NextResponse.redirect(new URL(ok ? "/nueva-clave" : "/recuperar?vencido=1", url));
}

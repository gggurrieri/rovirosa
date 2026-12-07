// Guardia sin proxy: recorre TODAS las pantallas privadas en tres estados.
// - Sin sesión → al login (y las descargas también).
// - Bloqueada por inactividad → el servidor no manda nada de la pantalla y lleva a desbloquear;
//   acciones y descargas tampoco hacen nada.
// - Con el pase de Supabase vencido → "Un momento…", se renueva solo y queda en la misma pantalla.
const fs = require("node:fs");
const path = require("node:path");
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const uno = (q) => c.sql(q).split("\n")[0];

// Todas las page.tsx de la app, con ids reales donde la dirección los pide.
const ids = {
  "[id]@viajes": uno(`select id from public.viajes where empresa_id = '${EMPRESA}' order by numero limit 1`),
  "[id]@clientes": uno(`select id from public.clientes where empresa_id = '${EMPRESA}' limit 1`),
  "[id]@pagos": uno(`select id from public.pagos where empresa_id = '${EMPRESA}' and anulado_en is null limit 1`),
  "[id]@choferes": uno(`select id from public.choferes where empresa_id = '${EMPRESA}' limit 1`),
  "[id]@tarifas": uno(`select id from public.tarifas where empresa_id = '${EMPRESA}' limit 1`),
  "[id]@unidades": uno(`select id from public.unidades where empresa_id = '${EMPRESA}' limit 1`),
  "[unidad]@mantenimiento": uno(`select id from public.unidades where empresa_id = '${EMPRESA}' limit 1`),
  "[id]@bloqueos": uno(`select id from public.bloqueos_disponibilidad where empresa_id = '${EMPRESA}' limit 1`),
  "[numero]@constancias": uno(`select numero from public.constancias where empresa_id = '${EMPRESA}' limit 1`) || "1",
};
function paginas(dir, base = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isFile()) return e.name === "page.tsx" ? [base || "/"] : [];
    const seg = e.name.startsWith("(") ? "" : `/${e.name}`;
    return paginas(path.join(dir, e.name), base + seg);
  });
}
const RAIZ = path.join(__dirname, "../../app/(app)");
const RUTAS = paginas(RAIZ)
  .map((r) => {
    const partes = r.split("/");
    // Cada parte variable toma el id según la parte anterior: /viajes/[id], /pagos/[id], …
    return partes.map((p, i) => (p.startsWith("[") ? ids[`${p}@${partes[i - 1]}`] || "undefined" : p)).join("/");
  })
  .filter((r) => !r.includes("undefined") && !/\/\//.test(r))
  .concat(["/muestra/inicio"]);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const leer = (t) => JSON.parse(Buffer.from(t, "base64url").toString());

/** Reescribe la cookie de sesión de Supabase como si el pase hubiera vencido hace una hora. */
async function vencerSesion(ctx) {
  const todas = await ctx.cookies();
  const partes = todas.filter((k) => /^sb-[a-z0-9]+-auth-token(\.\d+)?$/.test(k.name)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const nombre = partes[0].name.replace(/\.\d+$/, "");
  const valor = partes.map((k) => k.value).join("");
  const sesion = JSON.parse(Buffer.from(valor.replace(/^base64-/, ""), "base64url").toString());
  const antes = Math.floor(Date.now() / 1000) - 3600;
  const [h, p] = sesion.access_token.split(".");
  sesion.access_token = `${h}.${b64({ ...leer(p), exp: antes })}.firma`;
  sesion.expires_at = antes;
  for (const k of partes) await ctx.clearCookies({ name: k.name });
  await ctx.addCookies([{ name: nombre, value: `base64-${b64(sesion)}`, url: c.APP, sameSite: "Lax" }]);
  return nombre;
}

(async () => {
  c.ok(RUTAS.length >= 40, `Recorre ${RUTAS.length} pantallas privadas`);
  const navegador = await c.abrirNavegador();

  // 1. Sin sesión: ninguna pantalla ni descarga muestra nada; todas llevan al login
  const anonima = await c.nuevaPagina(navegador, { ancho: 375 });
  const sinLogin = [];
  for (const r of RUTAS) {
    const resp = await anonima.request.get(`${c.APP}${r}`, { maxRedirects: 0 });
    if (resp.status() !== 307 || !(resp.headers().location ?? "").endsWith("/login")) sinLogin.push(`${r} (${resp.status()})`);
  }
  c.ok(sinLogin.length === 0, `Sin sesión, todas las pantallas llevan al login${sinLogin.length ? `: falla en ${sinLogin.join(", ")}` : ""}`);
  const desc = await anonima.request.get(`${c.APP}/viajes/exportar`, { maxRedirects: 0 });
  c.ok(desc.status() === 307 && desc.headers().location.endsWith("/login"), "Sin sesión, exportar viajes lleva al login (no descarga)");
  await anonima.goto(`${c.APP}/cobros`);
  c.ok(new URL(anonima.url()).pathname === "/login", "Sin sesión, abrir /cobros en el navegador termina en el login");

  // 2. Con sesión: el login manda a Inicio, y las pantallas cargan
  const cel = await c.nuevaPagina(navegador, { ancho: 375 });
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/login`);
  c.ok(new URL(cel.url()).pathname === "/", "Con sesión, ir al login lleva a Inicio");
  const caidas = [];
  for (const r of RUTAS) {
    const resp = await cel.request.get(`${c.APP}${r}`, { maxRedirects: 0 });
    if (resp.status() >= 300 && resp.status() !== 404) caidas.push(`${r} (${resp.status()})`);
  }
  c.ok(caidas.length === 0, `Con sesión, todas las pantallas cargan${caidas.length ? `: falla en ${caidas.join(", ")}` : ""}`);

  // 3. Pase vencido (la app estuvo cerrada más de una hora): se renueva solo, sin pasar por el login
  const nombreCookie = await vencerSesion(cel.context());
  const vencidaHtml = await cel.request.get(`${c.APP}/cobros`, { maxRedirects: 0 });
  const htmlVencida = await vencidaHtml.text();
  c.ok(vencidaHtml.status() === 401 && !htmlVencida.includes("Quién me debe") && !htmlVencida.includes("Empresa:"), "Pase vencido: el servidor no arma la pantalla (ni manda datos) y pide renovar");
  const registro = [];
  cel.on("console", (m) => registro.push(`consola: ${m.text()}`));
  cel.on("request", (r) => r.url().includes("54321") && registro.push(`pedido: ${r.method()} ${r.url()}`));
  cel.on("framenavigated", (f) => f === cel.mainFrame() && registro.push(`url: ${f.url()}`));
  await cel.goto(`${c.APP}/cobros`);
  await cel.waitForFunction(() => document.body.innerText.includes("Quién me debe"), null, { timeout: 15000 }).catch(async (e) => {
    console.log(registro.join("\n"), "\nTEXTO:", await cel.locator("body").innerText());
    throw e;
  });
  const renovada = (await cel.context().cookies()).filter((k) => k.name.startsWith(nombreCookie)).map((k) => k.value).join("");
  const vence = JSON.parse(Buffer.from(renovada.replace(/^base64-/, ""), "base64url").toString()).expires_at;
  c.ok(new URL(cel.url()).pathname === "/cobros" && vence > Date.now() / 1000 + 600, "Pase vencido: se renueva solo y queda en Cobros (sin pasar por el login)");
  // Una descarga con el pase vencido lo renueva en el servidor y descarga
  await vencerSesion(cel.context());
  const exp = await cel.request.get(`${c.APP}/viajes/exportar`, { maxRedirects: 0 });
  c.ok(exp.status() === 200 && (exp.headers()["content-type"] ?? "").includes("csv"), "Pase vencido: exportar viajes renueva la sesión y descarga");

  // 4. Bloqueada por inactividad: el servidor no manda ninguna pantalla
  await cel.goto(`${c.APP}/`);
  await cel.evaluate(() => fetch("/desbloquear/armar", { method: "POST", body: JSON.stringify({ conLlave: true }) }));
  let tr;
  for (let i = 0; i < 25 && !tr; i++) {
    tr = (await cel.context().cookies()).find((k) => k.name === "tr_bloqueo");
    if (!tr) await new Promise((r) => setTimeout(r, 200));
  }
  c.ok(!!tr, "Con llave, el servidor lleva la cuenta del bloqueo");
  await cel.goto("about:blank");
  // Al salir de la pantalla, la app avisa al servidor (latido): esperar a que llegue antes de
  // simular la hora vieja, si no la respuesta del latido la pisa.
  await new Promise((r) => setTimeout(r, 1500));
  tr = (await cel.context().cookies()).find((k) => k.name === "tr_bloqueo");
  const [u, m] = tr.value.split(".");
  await cel.context().clearCookies({ name: "tr_bloqueo" });
  await cel.context().addCookies([{ name: "tr_bloqueo", value: `${u}.${m}.${Date.now() - 60 * 60_000}`, url: c.APP, httpOnly: true, sameSite: "Lax" }]);
  const filtradas = [];
  for (const r of RUTAS) {
    const resp = await cel.request.get(`${c.APP}${r}`, { maxRedirects: 0 });
    const html = await resp.text();
    if (resp.status() !== 403 || html.includes("Empresa:") || html.includes("Por cobrar")) filtradas.push(`${r} (${resp.status()})`);
  }
  c.ok(filtradas.length === 0, `Bloqueada, ninguna pantalla manda su contenido${filtradas.length ? `: falla en ${filtradas.join(", ")}` : ""}`);
  const bExp = await cel.request.get(`${c.APP}/viajes/exportar`, { maxRedirects: 0 });
  c.ok(bExp.status() === 307 && bExp.headers().location.includes("/desbloquear?volver=%2Fviajes%2Fexportar"), "Bloqueada, exportar viajes no descarga (va a desbloquear)");
  const bPost = await cel.request.post(`${c.APP}/mas/exportar/descargar`, { headers: { origin: c.APP }, maxRedirects: 0 });
  c.ok(bPost.status() === 423, "Bloqueada, la descarga de respaldo (POST) responde 423");
  await cel.goto(`${c.APP}/viajes`);
  await cel.waitForURL(/\/desbloquear\?volver=%2Fviajes/, { timeout: 15000 });
  c.ok(true, "Bloqueada, abrir /viajes lleva a la pantalla de Face ID (y después vuelve ahí)");

  // 5. Una acción con la app bloqueada no se ejecuta (por ejemplo, cargar un costo fijo)
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/gastos/costos-fijos`);
  const form = pc.locator("form[aria-label='Agregar un costo fijo']");
  await form.locator("input[name=nombre]").fill("Prueba bloqueada");
  await form.locator("input[name=monto]").fill("1000");
  await pc.evaluate(() => fetch("/desbloquear/armar", { method: "POST", body: JSON.stringify({ conLlave: true }) }));
  const tr2 = (await pc.context().cookies()).find((k) => k.name === "tr_bloqueo");
  const [u2, m2] = tr2.value.split(".");
  await pc.context().clearCookies({ name: "tr_bloqueo" });
  await pc.context().addCookies([{ name: "tr_bloqueo", value: `${u2}.${m2}.${Date.now() - 60 * 60_000}`, url: c.APP, httpOnly: true, sameSite: "Lax" }]);
  await form.locator("button[type=submit]").click();
  await pc.waitForURL(/\/desbloquear/, { timeout: 15000 });
  c.ok(c.sql("select count(*) from public.costos_fijos where nombre = 'Prueba bloqueada'") === "0", "Bloqueada, una acción (cargar un costo fijo) no se ejecuta y lleva a Face ID");

  // 6. Desbloquear con la llave (/desbloquear/llave) es solo para quien ya está adentro, desde la app
  const datosLlave = Buffer.alloc(37);
  datosLlave[32] = 0x05; // persona presente y verificada (si no, corta antes por falta de Face ID)
  const cuerpoLlave = JSON.stringify({ challengeId: "x", credential: { id: "a", rawId: "a", type: "public-key", response: { clientDataJSON: "a", authenticatorData: datosLlave.toString("base64url"), signature: "a" } } });
  const sinOrigen = await anonima.request.post(`${c.APP}/desbloquear/llave`, { headers: { "content-type": "application/json" }, data: cuerpoLlave });
  const textoPlano = await anonima.request.post(`${c.APP}/desbloquear/llave`, { headers: { origin: c.APP, "content-type": "text/plain" }, data: cuerpoLlave });
  const sinSesion = await anonima.request.post(`${c.APP}/desbloquear/llave`, { headers: { origin: c.APP, "content-type": "application/json" }, data: cuerpoLlave });
  c.ok(
    sinOrigen.status() === 403 && textoPlano.status() === 415 && sinSesion.status() === 401 && (await sinSesion.json()).error.code === "sin_sesion",
    `Desbloquear con llave: sin origen 403, formulario de otro sitio 415, sin sesión 401 (${sinOrigen.status()}, ${textoPlano.status()}, ${sinSesion.status()})`,
  );

  // 7. El link del chofer sigue limitando el tamaño de lo que se manda (proxy chico, solo ahí)
  const grande = await anonima.request.post(`${c.APP}/entrega/token-cualquiera`, { data: "x".repeat(500_000), headers: { "content-type": "text/plain" } });
  c.ok(grande.status() === 413, "El link del chofer rechaza envíos de más de 400 KB");

  await c.terminar(navegador);
})();

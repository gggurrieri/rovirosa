// Tablero de adopción de la plataforma (/plataforma): solo para admins de TrakRoad.
// El dueño de una empresa no lo ve (ni en el menú ni con el link); la admin ve todas las
// empresas, con alertas, y sus propios ingresos de soporte no cuentan como uso.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // dueña de Rovirosa (demo) en las pruebas

/** Entra con contraseña, activa Face ID (autenticador virtual de Chromium) y vuelve a entrar con Face ID. */
async function entrarConFaceID(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto(`${c.APP}/`);
  const oferta = page.locator("section[aria-label='Activar Face ID']");
  await oferta.waitFor();
  await oferta.locator("button:has-text('Activar')").click();
  await page.waitForSelector("[role=status]:has-text('Listo')");
  await page.goto(`${c.APP}/mas`);
  await Promise.all([page.waitForURL(/login/), page.click("button:has-text('Cerrar sesión')")]);
  const boton = page.locator("button:has-text('Entrar con')");
  await boton.waitFor();
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), boton.click()]);
  await c.texto(page);
}

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Sin ser admin: no hay link en Más y el link directo da "no encontrado"
  const otra = await c.nuevaPagina(navegador);
  await c.entrar(otra, "otra@demo.com");
  await otra.goto(`${c.APP}/mas`);
  c.ok(!(await c.texto(otra)).includes("Adopción"), "El dueño de una empresa no ve 'Adopción' en Más");
  await otra.goto(`${c.APP}/plataforma`);
  const t1 = await c.texto(otra);
  c.ok(!t1.includes("Rovirosa") && !t1.includes("Recuperado"), "Con el link directo, el dueño de una empresa no ve el tablero ni otras empresas");
  c.ok(t1.includes("No encontramos lo que buscabas"), "Ve la pantalla de 'no encontrado'");

  // 2. La admin: Rovirosa (demo) con soporte que no cuenta, y la otra empresa con uso propio
  c.sql("update public.empresas set creado_en = now() - interval '30 days'");
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  // Un administrativo de Rovirosa (demo) que entró hace 4 días
  c.sql("insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000005', 'ana@demo.com')");
  c.sql("insert into public.perfiles (user_id, empresa_id, nombre, rol) values ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Ana', 'administrativo')");
  c.sql("insert into public.accesos (empresa_id, user_id, dia) values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000005', public.hoy_ar() - 4)");
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");
  await page.goto(`${c.APP}/mas`);
  c.ok((await c.texto(page)).includes("Adopción"), "La admin ve 'Adopción' en Más");
  await page.getByRole("link", { name: /Adopción/ }).click();
  await page.waitForURL(/\/plataforma/);
  // Con contraseña no alcanza: es la cuenta que ve todas las empresas
  let t = await c.texto(page);
  c.ok(t.includes("entrá con Face ID") && !t.includes("Otra transportista"), "Entrando con contraseña, la admin no ve el tablero: le pide Face ID");
  await entrarConFaceID(page);
  await page.goto(`${c.APP}/plataforma`);
  await c.texto(page);
  await page.getByRole("link", { name: /Rovirosa \(demo\)/ }).click();
  await page.waitForURL(/empresa=00000000-0000-4000-8000-000000000001/);
  t = await c.texto(page);
  c.ok(t.includes("Rovirosa (demo)") && t.includes("Otra transportista"), "Ve todas las empresas");
  c.ok(t.includes("No hay usuario dueño"), "Rovirosa (demo): solo entra soporte, así que avisa que no hay dueño propio");
  c.ok(t.includes("No cuenta 1 usuario de soporte"), "Aclara que soporte no cuenta");
  c.ok(t.includes("Administrativo no entra hace 4 días"), "Avisa quién dejó de entrar y hace cuántos días");
  c.ok(!t.includes("Ana") && !t.includes("Gabi"), "No muestra nombres de personas: solo el rol");
  c.ok(t.includes("Recuperado este mes") && t.includes("Activación") && t.includes("Carga por semana"), "Muestra recuperado, activación y carga por semana");
  c.ok(c.sql(`select count(*) from public.accesos where user_id = '${GABI}'`) === "1", "El uso de la admin igual se anota (pero no se cuenta para la empresa)");
  c.ok(await c.sinScrollHorizontal(page), "Sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/plataforma-375.png`, fullPage: true });

  // 3. Elegir la otra empresa: sin viajes y sin administrativo
  await page.getByRole("link", { name: /Otra transportista/ }).click();
  await page.waitForURL(/empresa=00000000-0000-4000-8000-000000000002/);
  t = await c.texto(page);
  // "Actualizar" se queda en la empresa elegida
  await page.getByRole("link", { name: "Actualizar" }).click();
  await page.waitForLoadState("networkidle");
  c.ok(page.url().includes("empresa=00000000-0000-4000-8000-000000000002"), "Actualizar se queda en la empresa elegida");
  c.ok(t.includes("No hay usuario administrativo") && !t.includes("No hay usuario dueño"), "La otra empresa tiene dueño propio pero no administrativo");
  c.ok(t.includes("Todavía no cargaron ningún viaje"), "Avisa que la empresa no cargó viajes");

  // 4. Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await entrarConFaceID(pc);
  await pc.goto(`${c.APP}/plataforma`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/plataforma-1280.png`, fullPage: true });

  for (const p of [otra, page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

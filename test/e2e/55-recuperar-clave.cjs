// «Olvidé mi contraseña»: pedir el link (misma respuesta exista o no el email), abrirlo, elegir la
// contraseña nueva y entrar con ella. El permiso para elegirla sale solo del link, nunca de una
// sesión abierta cualquiera; el link se usa una vez y el de por defecto, en el mismo navegador.
const c = require("./comun.cjs");

const SIMULADO = "http://127.0.0.1:54321";
const EMAIL = "dueno@demo.com";
const mail = async (email) => (await fetch(`${SIMULADO}/_mail?email=${encodeURIComponent(email)}`)).json();

// Abrir el link del mail: primero «Continuar» (abrirlo solo no lo gasta) y después el toque.
async function abrirLink(page, query) {
  await page.goto(`${c.APP}/auth/recuperar?${query}`);
  await page.waitForURL(/\/recuperar\/continuar\?/);
  await Promise.all([page.waitForURL((u) => u.pathname !== "/recuperar/continuar"), page.click("button:has-text('Continuar')")]);
}

async function pedirLink(page, email) {
  await page.goto(`${c.APP}/recuperar`);
  await page.fill("input[name=email]", email);
  await page.click("button[type=submit]");
  await page.waitForSelector("text=Revisá tu email");
}

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);

  // 1. Desde el ingreso
  await cel.goto(`${c.APP}/login`);
  await Promise.all([cel.waitForURL(/\/recuperar$/), cel.click("a:has-text('¿Olvidaste tu contraseña?')")]);
  c.ok(await c.sinScrollHorizontal(cel), "Recuperar contraseña sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/55-recuperar-375.png` });

  // 2. Un email sin usuario recibe la misma respuesta (nadie puede averiguar quién tiene usuario)
  await pedirLink(cel, "nadie-tiene-esto@demo.com");
  const tNadie = await c.texto(cel);
  c.ok(tNadie.includes("Si ese email tiene usuario en TrakRoad") && !(await mail("nadie-tiene-esto@demo.com")).code,
    "Email sin usuario: misma pantalla y no se manda nada");

  // 3. Email con usuario: link por defecto (code), en el mismo navegador
  await pedirLink(cel, EMAIL);
  await cel.screenshot({ path: `${c.CAPTURAS}/55-revisa-email-375.png` });
  const primero = await mail(EMAIL);
  c.ok(Boolean(primero.code) && /\/auth\/recuperar$/.test(primero.redirect_to ?? ""), "Se manda el mail con el link a /auth/recuperar");

  // El link por defecto abierto en otro navegador no sirve (y lo explica)
  const otro = await c.nuevaPagina(navegador);
  await abrirLink(otro, `code=${primero.code}`);
  c.ok(/\/recuperar\?vencido=link$/.test(otro.url()) && (await c.texto(otro)).includes("Ese link ya no sirve"),
    "El link por defecto en otro navegador avisa y ofrece pedir uno nuevo");

  await pedirLink(cel, EMAIL);
  const segundo = await mail(EMAIL);
  // Abrirlo (como hacen los antivirus del mail) sin tocar «Continuar» no lo gasta
  const antivirus = await c.nuevaPagina(navegador);
  await antivirus.goto(`${c.APP}/auth/recuperar?code=${segundo.code}`);
  c.ok((await c.texto(antivirus)).includes("Continuar"), "Abrir el link muestra «Continuar» sin usarlo");
  await abrirLink(cel, `code=${segundo.code}`);
  await cel.waitForURL(/\/nueva-clave$/);
  let t = await c.texto(cel);
  c.ok(t.includes("Elegí tu contraseña nueva") && t.includes(EMAIL), "El link abre «Elegí tu contraseña nueva» con el email");

  await cel.fill("input[name=password]", "camion2026");
  await cel.fill("input[name=repetir]", "camion2027");
  await cel.click("button[type=submit]");
  await cel.waitForSelector("form [role=alert]");
  c.ok((await c.texto(cel)).includes("no coinciden"), "Si no coinciden, lo dice");

  // Una de 8 (como la anterior de la demo): el formulario pide 10 y, aunque se saltee el
  // navegador, el servidor también la rechaza.
  c.ok((await cel.getAttribute("input[name=password]", "minlength")) === "10" && (await c.texto(cel)).includes("mínimo 10 caracteres"), "El formulario pide 10 caracteres como mínimo");
  await cel.evaluate(() => document.querySelectorAll("input[minlength]").forEach((i) => i.removeAttribute("minlength")));
  await cel.fill("input[name=password]", "demo1234");
  await cel.fill("input[name=repetir]", "demo1234");
  await cel.click("button[type=submit]");
  await cel.waitForSelector("form [role=alert]:has-text('al menos 10 caracteres')");
  c.ok(true, "Una contraseña de 8 caracteres no se acepta (también en el servidor)");

  await cel.fill("input[name=password]", "camion2026");
  await cel.fill("input[name=repetir]", "camion2026");
  await cel.check("text=Mostrar contraseña");
  c.ok((await cel.getAttribute("input[name=password]", "type")) === "text", "«Mostrar contraseña» deja ver lo que se escribió");
  await cel.click("button[type=submit]");
  await cel.waitForSelector("text=Listo, ya tenés contraseña nueva");
  await cel.screenshot({ path: `${c.CAPTURAS}/55-listo-375.png` });
  await Promise.all([cel.waitForURL((u) => u.pathname === "/"), cel.click("a:has-text('Seguir acá')")]);
  c.ok(!(await c.texto(cel)).includes("Entrar"), "«Seguir acá» lleva a Inicio con la sesión abierta");

  // 4. Entrar con la contraseña nueva sí, con la vieja no
  const nueva = await c.nuevaPagina(navegador);
  await c.entrar(nueva, EMAIL, "demo1234");
  c.ok(nueva.url().includes("/login"), "Con la contraseña vieja ya no entra");
  await c.entrar(nueva, EMAIL, "camion2026");
  c.ok(!nueva.url().includes("/login"), "Con la contraseña nueva entra");

  // 5. Con una sesión normal (celular prestado) no se puede cambiar la contraseña sin el link
  await nueva.goto(`${c.APP}/nueva-clave`);
  c.ok(/\/recuperar\?vencido=link$/.test(nueva.url()), "Una sesión abierta cualquiera no alcanza para elegir contraseña");

  // 6. El link con token_hash (plantilla nueva del mail) sirve en otro dispositivo, una sola vez
  await pedirLink(cel, EMAIL);
  const tercero = await mail(EMAIL);
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await abrirLink(pc, `token_hash=${tercero.token_hash}&type=recovery`);
  await pc.waitForURL(/\/nueva-clave$/);
  c.ok(await c.sinScrollHorizontal(pc), "Contraseña nueva sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/55-nueva-clave-1280.png` });
  const reuso = await c.nuevaPagina(navegador);
  await abrirLink(reuso, `token_hash=${tercero.token_hash}&type=recovery`);
  c.ok(/\/recuperar\?vencido=link$/.test(reuso.url()), "El link del mail se usa una sola vez");

  // 7. Un link inventado no sirve
  await abrirLink(reuso, "token_hash=inventado&type=recovery");
  c.ok(/\/recuperar\?vencido=link$/.test(reuso.url()), "Un link inventado no sirve");

  // 8. Otro sitio no puede usar un link en nombre de alguien (el POST pide nuestro origen)
  await pedirLink(cel, EMAIL);
  const cuarto = await mail(EMAIL);
  const ajeno = await fetch(`${c.APP}/auth/recuperar`, {
    method: "POST", redirect: "manual",
    headers: { origin: "https://otro-sitio.com", "content-type": "application/x-www-form-urlencoded" },
    body: `token_hash=${cuarto.token_hash}&type=recovery`,
  });
  c.ok(/vencido=link$/.test(ajeno.headers.get("location") ?? ""), "Un POST desde otro sitio no usa el link");

  await navegador.close();
  c.terminar();
})();

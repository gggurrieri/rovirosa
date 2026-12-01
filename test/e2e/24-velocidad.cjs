// Respuesta al toque: las pantallas internas muestran "cargando" al instante, y Más → Velocidad
// mide en qué se va el tiempo (servidor y red del celular).
const c = require("./comun.cjs");

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Con el servidor lento, el toque igual cambia la pantalla enseguida (esqueleto de carga)
  await cel.goto(`${c.APP}/cobros`);
  await cel.waitForSelector("a:has-text('Registrar pago')");
  await cel.waitForTimeout(1500); // la app precarga la pantalla de "cargando" mientras el botón está a la vista
  await cel.route("**/cobros/nuevo**", async (ruta) => { await new Promise((r) => setTimeout(r, 1500)); await ruta.continue(); });
  const t0 = Date.now();
  await cel.click("a:has-text('Registrar pago')");
  await cel.waitForSelector("[aria-busy=true][aria-label=Cargando]", { timeout: 1000 });
  const respuesta = Date.now() - t0;
  c.ok(respuesta < 600, `Al tocar "Registrar pago" se ve "cargando" enseguida (${respuesta} ms), aunque el servidor tarde`);
  await cel.waitForSelector("text=¿Quién pagó?", { timeout: 15000 });
  c.ok(true, "Después llega la pantalla completa");
  await cel.unroute("**/cobros/nuevo**");

  // 2. Velocidad (por link, no está en el menú): pasos del servidor y la red del celular
  await cel.goto(`${c.APP}/mas`);
  const menu = await c.texto(cel);
  c.ok(!menu.includes("Velocidad") && !menu.includes("Instalá la app") && !menu.includes("Sistema de diseño"), "Más no muestra Velocidad, Instalá la app ni Sistema de diseño (son de soporte)");
  await cel.goto(`${c.APP}/mas/diagnostico`);
  await cel.waitForSelector("text=Total en el servidor");
  const texto = await cel.locator("main").innerText();
  c.ok(/Verificar la sesión\s+\d+ ms/.test(texto) && /Total en el servidor\s+\d+ ms/.test(texto) && texto.includes("Región del servidor") && /Otra consulta \(conexión ya abierta\)\s+\d+ ms/.test(texto), "Velocidad muestra cada paso del servidor en ms");
  await cel.click("button:has-text('Medir la red')");
  await cel.waitForSelector("text=Red + servidor (sin datos)");
  const red = await cel.locator("main").innerText();
  c.ok(/Red del celular \(archivo fijo\)\s+\d+ ms/.test(red) && /Red \+ servidor \+ 1 consulta\s+\d+ ms/.test(red), "Mide la red del celular, la ida y vuelta al servidor y una consulta a la base");
  c.ok(await c.sinScrollHorizontal(cel), "Velocidad sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/velocidad.png`, fullPage: true });

  c.ok(cel.errores.length === 0, `Sin errores de JavaScript ${cel.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

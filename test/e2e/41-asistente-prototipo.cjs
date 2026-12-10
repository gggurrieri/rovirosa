// Prototipo del asistente: respuestas fijas de ejemplo, sin IA ni base. Solo soporte.
// - /diseno/asistente: aviso, sugerencias, texto libre, pregunta ambigua, voto.
// - Ícono flotante 💬 en las pantallas: panel, sugerencias según la pantalla, dictado (simulado),
//   Esc, no aparece en formularios, la conversación sigue al navegar.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001";

/** Espera la respuesta nueva (el chat guarda las anteriores) y devuelve su texto. */
async function respuesta(donde) {
  await donde.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 5000 });
  const r = donde.getByRole("region", { name: "Respuesta" }).last();
  await r.getByText("¿Te sirvió?").waitFor({ timeout: 5000 });
  return r.innerText();
}

/** Reconocimiento de voz falso: al empezar "escucha" una frase y termina. */
const VOZ_FALSA = () => {
  const Falso = class {
    start() {
      setTimeout(() => {
        this.onresult?.({ results: [Object.assign([{ transcript: "¿quién me pagó esta semana?" }], { isFinal: true })] });
        this.onend?.();
      }, 200);
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  };
  for (const nombre of ["SpeechRecognition", "webkitSpeechRecognition"]) {
    Object.defineProperty(window, nombre, { value: Falso, configurable: true, writable: true });
  }
};

(async () => {
  const navegador = await c.abrirNavegador();
  const page = await c.nuevaPagina(navegador);
  await page.addInitScript(VOZ_FALSA);
  await c.entrar(page, "dueno@demo.com");

  // 1. Sin ser soporte: ni en Más, ni con el link, ni el ícono
  await page.goto(`${c.APP}/mas`);
  c.ok(!(await c.texto(page)).includes("Prototipo del asistente"), "Sin ser soporte, no aparece en Más");
  c.ok((await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).count()) === 0, "Sin ser soporte, no hay ícono flotante");
  await page.goto(`${c.APP}/diseno/asistente`);
  c.ok((await c.texto(page)).includes("No encontramos lo que buscabas"), "Sin ser soporte, el link directo da 'no encontrado'");

  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  await page.goto(`${c.APP}/mas`);
  c.ok((await c.texto(page)).includes("Prototipo del asistente"), "Soporte lo ve en Más");

  // 2. Pantalla del prototipo
  await page.goto(`${c.APP}/diseno/asistente`);
  let t = await c.texto(page);
  c.ok(t.includes("Prototipo con datos de ejemplo"), "Avisa que son datos de ejemplo");
  // En un celular chico (375 × 667) el campo para escribir se ve sin deslizar, arriba del menú de abajo
  for (const alto of [667, 812]) {
    await page.setViewportSize({ width: 375, height: alto });
    const { campo, menu } = await page.evaluate(() => ({
      campo: document.getElementById("pregunta").closest("form").getBoundingClientRect().bottom,
      menu: Math.min(innerHeight, ...[...document.querySelectorAll("nav")].map((n) => n.getBoundingClientRect()).filter((r) => r.bottom >= innerHeight - 2 && r.height < 150).map((r) => r.top)),
    }));
    c.ok(campo <= menu, `A 375 × ${alto} el campo se ve sin deslizar (${Math.round(campo)} ≤ ${Math.round(menu)})`);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  c.ok((await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).count()) === 0, "En la pantalla del prototipo no hay ícono flotante");
  await page.locator("main").getByRole("button", { name: "¿Quién me debe más?" }).click();
  c.ok((await page.getByText("Buscando en tus viajes y cobros").count()) === 1, "Muestra que está buscando");
  t = await respuesta(page);
  c.ok(t.includes("Te deben $ 4.310.000") && t.includes("Pérez Autos"), "Responde quién debe más, con formato argentino");
  await page.locator("main").getByLabel("¿Qué querés saber?").fill("¿cuánto me debe Pérez?");
  await page.locator("main").getByRole("button", { name: "Enviar", exact: true }).click();
  t = await respuesta(page);
  c.ok(t.includes("¿Cuál?"), "Si hay dos clientes parecidos, pregunta cuál");
  await page.locator("main").getByRole("button", { name: "¿Cuánto me debe Pérez Autos?" }).click();
  t = await respuesta(page);
  c.ok(t.includes("Pérez Autos te debe $ 1.850.000"), "Responde la opción elegida");
  await page.locator("main").getByRole("button", { name: "Recordar por WhatsApp" }).last().click();
  c.ok((await c.texto(page)).includes("En la versión real"), "Los botones aclaran que es un prototipo");
  await page.locator("main").getByRole("button", { name: "Me sirvió", exact: true }).last().click();
  c.ok((await c.texto(page)).includes("¡Gracias!"), "Agradece el voto");
  c.ok((await page.locator("main").getByRole("region", { name: "Respuesta" }).count()) === 3, "Como en WhatsApp, las respuestas anteriores quedan en el chat");
  const enviar = page.locator("main").getByRole("button", { name: "Enviar" });
  c.ok((await page.locator("main").getByRole("button", { name: "Dictar" }).count()) === 1 && (await enviar.isDisabled()), "Micrófono a mano y Enviar apagado con el campo vacío");
  await page.locator("main").getByLabel("¿Qué querés saber?").fill("hola");
  c.ok(await enviar.isEnabled(), "Con texto, Enviar se prende");
  await page.locator("main").getByLabel("¿Qué querés saber?").fill("");

  // 3. Dictado (reconocimiento de voz simulado): escribe y pregunta solo
  await page.locator("main").getByRole("button", { name: "Dictar" }).click();
  t = await respuesta(page);
  c.ok(t.includes("Esta semana te pagaron"), "Dictar: lo que se dice se pregunta solo");

  // 4. Ícono flotante en Inicio: abre el panel con las sugerencias de Inicio
  await page.goto(`${c.APP}/`);
  await c.texto(page);
  const icono = page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true });
  const barra = page.getByRole("button", { name: "Preguntale a TrakRoad…" });
  c.ok((await barra.isVisible()) && (await icono.count()) === 0, "Inicio: con la barra para preguntar a la vista no hay ícono flotante");
  await barra.click();
  await page.getByRole("dialog", { name: "Preguntale a TrakRoad" }).waitFor();
  c.ok(true, "La barra de Inicio abre el asistente");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  c.ok((await icono.count()) === 1, "Soporte ve el ícono flotante en Inicio al bajar");
  await icono.click();
  const panel = page.getByRole("dialog", { name: "Preguntale a TrakRoad" });
  await panel.waitFor();
  c.ok((await panel.innerText()).includes("datos de ejemplo"), "El panel avisa que son datos de ejemplo");
  await panel.getByRole("button", { name: "¿Quién me debe más?" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("Te deben $ 4.310.000"), "Responde dentro del panel");
  c.ok(await c.sinScrollHorizontal(page), "Panel sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-panel-375.png` });
  await page.keyboard.press("Escape");
  c.ok(!(await panel.isVisible()), "Esc cierra el panel");
  c.ok(await icono.isVisible(), "Al cerrar, vuelve el ícono");

  // 4b. Orden: la Amarok está ocupada → alternativas → confirmar la reserva
  await icono.click();
  await panel.getByRole("button", { name: "Agendá un viaje a Bariloche el lunes 14 con la Amarok" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("La Amarok está ocupada el lunes 14/12"), "Orden: avisa que la unidad está ocupada");
  await panel.getByRole("button", { name: "Reservar la Amarok del miércoles 16/12 al sábado 19/12" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("¿Te la reservo?") && t.includes("miércoles 16/12"), "Orden: la alternativa elegida queda para confirmar");
  c.ok(!t.includes("Listo"), "Orden: no se guarda nada sin confirmar");
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-orden-375.png` });
  await panel.getByRole("button", { name: "Reservar la Amarok", exact: true }).click();
  t = await panel.getByRole("region", { name: "Respuesta" }).last().innerText();
  c.ok(t.includes("Listo: la Amarok quedó reservada para Bariloche") && t.includes("Falta completar"), "Orden: al confirmar avisa que es un prototipo");

  // 4b2. Teclado del iPhone: el área visible se achica y se corre; el panel la sigue
  await page.evaluate(() => {
    const vv = window.visualViewport;
    Object.defineProperty(vv, "height", { configurable: true, get: () => 400 });
    Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 120 });
    vv.dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(150);
  const visible = await panel.boundingBox();
  const cajaTexto = await panel.locator("form").boundingBox();
  const altoPantalla = await page.evaluate(() => window.innerHeight);
  const abajoCaja = Math.round(cajaTexto.y + cajaTexto.height);
  c.ok(Math.round(visible.y) === 132, `Con el teclado, el encabezado del panel queda arriba de lo visible (${Math.round(visible.y)})`);
  c.ok(abajoCaja <= 520 && abajoCaja >= 480, `Con el teclado, la caja de escritura queda justo encima del teclado (${abajoCaja})`);
  c.ok(Math.round(visible.y + visible.height) >= 120 + altoPantalla - 1, "Con el teclado, el panel tapa también la zona del teclado (no asoma la pantalla de atrás)");
  await page.evaluate(() => {
    const vv = window.visualViewport;
    delete vv.height;
    delete vv.offsetTop;
    vv.dispatchEvent(new Event("resize"));
  });

  // 4c. Cerrar tocando afuera con el campo enfocado: la barra de abajo y el ícono vuelven
  await panel.getByLabel("¿Qué querés saber?").fill("hola");
  await page.mouse.click(180, 4);
  await page.waitForTimeout(700);
  c.ok(!(await panel.isVisible()), "Tocar afuera cierra el panel");
  c.ok(await page.locator("[data-barra-inferior]").isVisible(), "Al cerrar con el campo enfocado, vuelve la barra de abajo");
  c.ok(await icono.isVisible(), "Al cerrar con el campo enfocado, vuelve el ícono");

  // 4d. Lo reservado queda en Viajes, Inicio y Calendario como "Falta completar" (solo en el navegador)
  const pedidos = page.getByRole("region", { name: "Pedidos del asistente" });
  await page.goto(`${c.APP}/viajes`);
  await c.texto(page);
  t = await pedidos.innerText();
  c.ok(t.includes("Amarok → Bariloche") && /Falta completar|Ya salió/.test(t) && t.includes("Falta: cliente, autos y precio"), "Viajes: muestra lo reservado con el asistente para completar");
  c.ok(await c.sinScrollHorizontal(page), "Viajes con el pedido sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-pedido-viajes-375.png` });
  await page.goto(`${c.APP}/`);
  await c.texto(page);
  c.ok((await pedidos.innerText()).includes("Amarok → Bariloche"), "Inicio: muestra el pedido para completar");
  await page.goto(`${c.APP}/calendario`);
  await c.texto(page);
  c.ok((await pedidos.innerText()).includes("Amarok → Bariloche"), "Calendario: muestra el pedido para completar");
  await page.goto(`${c.APP}/viajes`);
  await c.texto(page);
  await pedidos.getByRole("link", { name: "Completar viaje" }).click();
  await page.waitForURL(/\/viajes\/nuevo\?/);
  await c.texto(page);
  t = await page.innerText("main");
  const valores = await page.locator("main input:not([type=hidden])").evaluateAll((els) => els.map((e) => e.value));
  c.ok(t.includes("Pedido por el asistente"), "Completar: avisa que viene del asistente");
  c.ok(valores.includes("Bariloche") && valores.includes("2026-12-16") && valores.includes("2026-12-19"), `Completar: destino y fechas ya cargados (${valores.filter(Boolean).slice(0, 6).join(", ")})`);
  c.ok((await page.getByRole("button", { name: /→ Córdoba/ }).count()) === 0 && (await page.getByRole("button", { name: "Cambiar ruta" }).isVisible()), "Completar: muestra solo la ruta del pedido, con «Cambiar ruta»");
  c.ok(valores[0] !== "", `Completar: el origen sale del habitual de la empresa (${valores[0]})`);
  await page.screenshot({ path: `${c.CAPTURAS}/asistente-pedido-completar-375.png` });
  await page.getByRole("button", { name: "Cambiar ruta" }).click();
  c.ok(await page.getByRole("button", { name: /→ Córdoba/ }).first().isVisible(), "Cambiar ruta muestra las demás rutas");
  await page.goto(`${c.APP}/viajes`);
  await c.texto(page);
  await pedidos.getByRole("button", { name: /Descartar el pedido/ }).click();
  await page.waitForTimeout(100);
  c.ok((await pedidos.count()) === 0, "Descartar saca el pedido de Viajes");

  // 5. No aparece en formularios
  await page.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(page);
  c.ok((await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).count()) === 0, "En Nuevo viaje no hay ícono (taparía Guardar)");

  // 6. En el detalle de un viaje: sugerencias del viaje y la conversación anterior sigue
  const viaje = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' order by creado_en limit 1");
  await page.goto(`${c.APP}/viajes/${viaje}`);
  await c.texto(page);
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  await panel.waitFor();
  t = await panel.innerText();
  c.ok(t.includes("¿Este viaje ya está cobrado?"), "En un viaje, sugiere preguntas del viaje");
  // Al navegar desde el link de Inicio (sin recargar) la conversación sigue; con goto se recarga.
  await panel.getByRole("button", { name: "¿Este viaje ya está cobrado?" }).click();
  t = await respuesta(panel);
  c.ok(t.includes("De este viaje te falta cobrar"), "Responde la pregunta del viaje");
  await panel.getByRole("button", { name: "Cerrar" }).click();
  await page.getByRole("link", { name: "Cobros" }).first().click();
  await page.waitForURL(/\/cobros$/);
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  t = await panel.innerText();
  c.ok(t.includes("De este viaje te falta cobrar") && t.includes("¿Quién me pagó esta semana?"), "Al navegar, la conversación sigue y cambian las sugerencias");

  // 7. Bloqueo por inactividad: se cierra y se borra la conversación
  await page.evaluate(() => {
    document.documentElement.dataset.bloqueado = "1";
  });
  await page.waitForTimeout(200);
  c.ok(!(await panel.isVisible()), "Al bloquearse la app, el panel se cierra");
  await page.evaluate(() => {
    delete document.documentElement.dataset.bloqueado;
  });
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  await panel.waitFor();
  t = await panel.innerText();
  c.ok(!t.includes("De este viaje te falta cobrar"), "Después del bloqueo, la conversación arranca de cero");
  await panel.getByRole("button", { name: "Cerrar" }).click();
  // Volver a la pantalla donde estaba abierto no reabre el panel
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  await panel.waitFor();
  await page.goBack();
  await page.waitForURL((u) => !u.pathname.startsWith("/cobros"));
  await page.goForward();
  await page.waitForURL(/\/cobros$/);
  await c.texto(page);
  await page.waitForTimeout(200);
  c.ok(!(await panel.isVisible()), "Al volver a la pantalla donde estaba abierto, el panel no se reabre");

  // 8. Computadora: panel lateral, sin tapar la pantalla
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes`);
  await c.texto(pc);
  await pc.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const lateral = pc.getByRole("dialog", { name: "Preguntale a TrakRoad" });
  await lateral.waitFor();
  const caja = await lateral.boundingBox();
  c.ok(Math.round(caja.width) === 400 && Math.round(caja.x) === 880, `En la computadora es un panel lateral de 400 px (${caja.x}, ${caja.width})`);
  c.ok((await pc.evaluate(() => document.activeElement?.id)) === "pregunta-panel", "En la computadora, el foco va al campo");
  await lateral.getByRole("button", { name: "¿Qué viajes salen mañana?" }).click();
  t = await respuesta(lateral);
  c.ok(t.includes("Mañana sale 1 viaje"), "Responde a 1280 px");
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/asistente-panel-1280.png` });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

// Tour guiado: arranca solo la primera vez en cada dispositivo, se repite con «?», se adapta a lo que
// hay en pantalla (celular o computadora) y se apaga por empresa desde el backoffice.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const globo = (page) => page.locator("[data-tour-globo]");
/** Lo guardado para un tour en este dispositivo (la clave termina con el id del usuario). */
const guardado = (page, prefijo) =>
  page.evaluate((p) => {
    const k = Object.keys(localStorage).find((x) => x.startsWith(p + "."));
    return k ? localStorage.getItem(k) : null;
  }, prefijo);

/** Recorre el tour abierto con «Siguiente» y devuelve los títulos de los pasos. */
async function recorrer(page) {
  const titulos = [];
  for (let n = 0; n < 8; n++) {
    titulos.push(await globo(page).locator("#tour-titulo").innerText());
    const listo = globo(page).getByRole("button", { name: "Listo" });
    if (await listo.isVisible()) break;
    await globo(page).getByRole("button", { name: "Siguiente" }).click();
  }
  return titulos;
}

/** El globo entra entero en la pantalla y lo señalado queda a la vista. */
async function dentroDePantalla(page) {
  // Se ubica después de medir lo señalado (un cuadro más tarde)
  await page.waitForFunction(() => document.querySelector("[data-tour-globo]")?.getBoundingClientRect().top >= 0, null, { timeout: 3000 }).catch(() => {});
  const b = await globo(page).boundingBox();
  const v = page.viewportSize();
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1;
}

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Computadora: Inicio arranca solo, se recorre y queda visto
  const pc = await c.nuevaPagina(navegador, { ancho: 1280, tour: true });
  await c.entrar(pc, "dueno@demo.com");
  await c.texto(pc);
  await globo(pc).waitFor({ timeout: 5000 });
  c.ok((await globo(pc).innerText()).includes("Paso 1 de"), "Inicio: el tour arranca solo la primera vez");
  c.ok((await pc.evaluate(() => document.activeElement?.textContent)) === "Siguiente", "El foco va a «Siguiente»");
  c.ok(await dentroDePantalla(pc), "El globo entra en la pantalla (1280)");
  await pc.screenshot({ path: `${c.CAPTURAS}/50-inicio-1280.png` });
  let titulos = await recorrer(pc);
  c.ok(titulos[0] === "Tu día de un vistazo" && titulos.at(-1) === "Cuando tengas dudas", `Inicio: ${titulos.join(" · ")}`);
  await globo(pc).getByRole("button", { name: "Listo" }).click();
  c.ok(await globo(pc).isHidden(), "«Listo» lo cierra");
  c.ok((await guardado(pc, "trakroad.tour.inicio.computadora")) !== null, "Queda visto en esta computadora");
  await pc.reload();
  await c.texto(pc);
  await pc.waitForTimeout(1200);
  c.ok(await globo(pc).isHidden(), "La segunda vez no arranca solo");

  // «?» lo repite; Anterior vuelve; Esc lo cierra
  await pc.getByRole("button", { name: "Cómo funciona esta pantalla" }).click();
  await globo(pc).getByRole("button", { name: "Siguiente" }).click();
  await globo(pc).getByRole("button", { name: "Anterior" }).click();
  c.ok((await globo(pc).locator("#tour-titulo").innerText()) === "Tu día de un vistazo", "«?» lo repite y «Anterior» vuelve");
  await pc.keyboard.press("Tab");
  await pc.keyboard.press("Tab");
  await pc.keyboard.press("Tab");
  c.ok(await globo(pc).evaluate((g) => g.contains(document.activeElement)), "Con Tab el foco no sale del globo");
  await pc.keyboard.press("Escape");
  c.ok(await globo(pc).isHidden(), "Esc lo cierra");
  c.ok((await pc.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Cómo funciona esta pantalla", "El foco vuelve al «?»");

  // Clic en lo oscuro: el foco sigue en el globo, Esc cierra y lo de atrás queda inactivo
  await pc.getByRole("button", { name: "Cómo funciona esta pantalla" }).click();
  await pc.mouse.click(5, 700);
  c.ok(await globo(pc).evaluate((g) => g.contains(document.activeElement)), "Clic afuera: el foco sigue en el globo");
  c.ok(await pc.evaluate(() => document.querySelector("main")?.closest("[inert]") !== null), "Lo de atrás queda inactivo (inert)");
  await pc.keyboard.press("Escape");
  c.ok(await globo(pc).isHidden(), "Después del clic afuera, Esc igual cierra");
  c.ok(await pc.evaluate(() => document.querySelectorAll("[inert]").length === 0), "Al cerrar, la pantalla vuelve a responder");

  // 2. Viajes en la computadora: incluye Excel
  await pc.goto(`${c.APP}/viajes`);
  await c.texto(pc);
  await globo(pc).waitFor({ timeout: 5000 });
  await pc.screenshot({ path: `${c.CAPTURAS}/50-viajes-1280.png` });
  titulos = await recorrer(pc);
  c.ok(titulos.join("|") === "Cargá un viaje|Encontrá rápido|Tus viajes|Llevalo a Excel", `Viajes (compu): ${titulos.join(" · ")}`);
  await globo(pc).getByRole("button", { name: "Listo" }).click();
  // El atajo «/» del buscador no se lleva el foco con el tour abierto
  await pc.getByRole("button", { name: "Cómo funciona esta pantalla" }).click();
  await pc.keyboard.press("/");
  c.ok(await globo(pc).evaluate((g) => g.contains(document.activeElement)), "«/» no saca el foco del tour");
  await globo(pc).getByRole("button", { name: "Saltar" }).click();
  c.ok(await globo(pc).isHidden(), "Se cierra");

  // 3. Celular: Cobros con «Recordar», el globo no se sale y no tapa la barra de abajo de forma rara
  const cel = await c.nuevaPagina(navegador, { ancho: 375, tour: true });
  await c.entrar(cel, "dueno@demo.com");
  // Inicio ya visto (un valor de la versión anterior cuenta como todo visto)
  await cel.evaluate(() => localStorage.setItem("trakroad.tour.inicio.celular.aaaaaaaa-0000-4000-8000-000000000001", "x"));
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  await globo(cel).waitFor({ timeout: 5000 });
  c.ok(await dentroDePantalla(cel), "El globo entra en la pantalla (375)");
  await cel.screenshot({ path: `${c.CAPTURAS}/50-cobros-375-paso1.png` });
  await globo(cel).getByRole("button", { name: "Siguiente" }).click();
  c.ok((await globo(cel).innerText()).includes("Recordar"), "Con recordatorios prendidos, explica «Recordar»");
  c.ok(await dentroDePantalla(cel), "Paso 2 también entra en la pantalla");
  await cel.screenshot({ path: `${c.CAPTURAS}/50-cobros-375-paso2.png` });
  await globo(cel).getByRole("button", { name: "Saltar" }).click();
  c.ok((await guardado(cel, "trakroad.tour.cobros.celular")) !== null, "«Saltar» también lo da por visto");
  c.ok((await guardado(cel, "trakroad.tour.cobros.computadora")) === null, "Lo del celular no cuenta para la computadora");

  // Viajes en el celular: sin el paso de Excel (no está en pantalla)
  await cel.goto(`${c.APP}/viajes`);
  await c.texto(cel);
  await globo(cel).waitFor({ timeout: 5000 });
  titulos = await recorrer(cel);
  c.ok(!titulos.includes("Llevalo a Excel") && titulos.length === 3, `Viajes (celular) sin Excel: ${titulos.join(" · ")}`);
  await globo(cel).getByRole("button", { name: "Listo" }).click();
  // Un paso que aparece después (p. ej. la lista, con la cuenta recién empezada) se ofrece solo
  await cel.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("trakroad.tour.viajes.celular."));
    localStorage.setItem(k, JSON.stringify(["Cargá un viaje", "Encontrá rápido"]));
  });
  await cel.reload();
  await c.texto(cel);
  await globo(cel).waitFor({ timeout: 5000 });
  c.ok((await globo(cel).innerText()).includes("Paso 1 de 1") && (await globo(cel).locator("#tour-titulo").innerText()) === "Tus viajes", "Solo ofrece el paso nuevo");
  await globo(cel).getByRole("button", { name: "Listo" }).click();

  // 4. Detalle de un viaje en curso, en el celular
  const viaje = c.sql(`select id from public.viajes where empresa_id = '${EMPRESA}' and estado = 'en_viaje' limit 1`);
  await cel.goto(`${c.APP}/viajes/${viaje}`);
  await c.texto(cel);
  await globo(cel).waitFor({ timeout: 5000 });
  await cel.screenshot({ path: `${c.CAPTURAS}/50-viaje-375.png` });
  titulos = await recorrer(cel);
  c.ok(titulos[0] === "En qué está" && titulos.includes("El link del chofer") && titulos.includes("Cada auto, su cobro"), `Viaje: ${titulos.join(" · ")}`);
  // Cambiar de pantalla a la mitad: no queda visto
  await cel.goto(`${c.APP}/viajes/${viaje}`);
  await c.texto(cel);
  await cel.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("trakroad.tour.viaje.celular.")).forEach((k) => localStorage.removeItem(k)));
  await cel.reload();
  await globo(cel).waitFor({ timeout: 5000 });
  await cel.goto(`${c.APP}/cobros`);
  c.ok((await guardado(cel, "trakroad.tour.viaje.celular")) === null, "Si se va a la mitad, queda sin ver");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375");

  // 5. Apagado desde el backoffice: ni «?» ni tour
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_en, cambiado_por) values ('${EMPRESA}', 'tour', false, now(), 'aaaaaaaa-0000-4000-8000-000000000001')
         on conflict (empresa_id, funcion) do update set activa = false`);
  await pc.evaluate(() => localStorage.clear());
  await pc.goto(`${c.APP}/cobros`);
  await c.texto(pc);
  await pc.waitForTimeout(1200);
  c.ok((await pc.getByRole("button", { name: "Cómo funciona esta pantalla" }).count()) === 0, "Apagado: no hay «?»");
  c.ok(await globo(pc).isHidden(), "Apagado: no arranca");

  for (const pg of [pc, cel]) c.ok(pg.errores.length === 0, `Sin errores de JavaScript (${pg.errores.join(" | ") || "ninguno"})`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

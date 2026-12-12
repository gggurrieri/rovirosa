// Tour guiado, parte 2: Clientes, Gastos, Calendario, Mantenimiento, Métricas, Configuración y Más.
// En cada pantalla, a 1280 y a 375 px: arranca solo, cada paso entra en la pantalla y señala algo visible,
// no deja scroll horizontal y «Listo» lo cierra.
const c = require("./comun.cjs");

const globo = (page) => page.locator("[data-tour-globo]");

const PANTALLAS = [
  ["/clientes", "Sumá un cliente"],
  ["/gastos", "Cuánto se gastó"],
  ["/calendario", null],
  ["/mantenimiento", "Cada unidad"],
  ["/metricas", "La foto de la cobranza"],
  ["/configuracion", "Tarifas"],
  ["/mas", "Tu cuenta"],
];

/** Recorre el tour: en cada paso, el globo entra en la pantalla y el marco está sobre algo visible. */
async function recorrer(page) {
  const titulos = [];
  let todoAdentro = true;
  for (let n = 0; n < 8; n++) {
    await page.waitForFunction(() => document.querySelector("[data-tour-globo]")?.getBoundingClientRect().top >= 0, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(150);
    const b = await globo(page).boundingBox();
    const f = await page.locator("[data-tour-foco]").boundingBox();
    const v = page.viewportSize();
    if (!b || !f || b.x < 0 || b.y < 0 || b.x + b.width > v.width + 1 || b.y + b.height > v.height + 1 || f.height < 8) todoAdentro = false;
    titulos.push(await globo(page).locator("#tour-titulo").innerText());
    const listo = globo(page).getByRole("button", { name: "Listo" });
    if (await listo.isVisible()) {
      await listo.click();
      break;
    }
    await globo(page).getByRole("button", { name: "Siguiente" }).click();
  }
  return { titulos, todoAdentro };
}

(async () => {
  const navegador = await c.abrirNavegador();
  for (const ancho of [1280, 375]) {
    const page = await c.nuevaPagina(navegador, { ancho, tour: true });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    // Inicio ya visto
    await globo(page).waitFor({ timeout: 5000 }).catch(() => {});
    if (await globo(page).isVisible()) await page.keyboard.press("Escape");

    for (const [ruta, primero] of PANTALLAS) {
      await page.goto(`${c.APP}${ruta}`);
      await c.texto(page);
      const aparecio = await globo(page)
        .waitFor({ timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      c.ok(aparecio, `${ruta} (${ancho}): el tour arranca solo`);
      if (!aparecio) continue;
      await page.screenshot({ path: `${c.CAPTURAS}/51${ruta.replaceAll("/", "-")}-${ancho}.png` });
      const { titulos, todoAdentro } = await recorrer(page);
      c.ok(titulos.length >= 2 && (!primero || titulos[0] === primero), `${ruta} (${ancho}): ${titulos.join(" · ")}`);
      c.ok(todoAdentro, `${ruta} (${ancho}): cada paso entra en la pantalla y señala algo visible`);
      c.ok(await globo(page).isHidden(), `${ruta} (${ancho}): «Listo» lo cierra`);
      c.ok(await c.sinScrollHorizontal(page), `${ruta} (${ancho}): sin scroll horizontal`);
      c.ok((await page.locator("[data-tour-ayuda]").count()) === 1, `${ruta} (${ancho}): un solo «?»`);
    }
    c.ok(page.errores.length === 0, `Sin errores de JavaScript a ${ancho} (${page.errores.join(" | ") || "ninguno"})`);
  }
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

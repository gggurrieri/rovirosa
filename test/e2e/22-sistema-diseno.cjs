// Sistema de diseño: el catálogo carga, todo lo que se toca mide 44 px o más y no hay scroll horizontal.
const c = require("./comun.cjs");

/** Elementos tocables de <main> con menos de 44 px de alto (o de ancho, salvo los links de texto). */
const chicos = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main a, main button, main input:not([type=hidden]):not(.sr-only), main select, main textarea, main label:has(input.sr-only)")]
      .filter((e) => e.offsetParent !== null)
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44)
      .map(({ e, r }) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.height)}px`),
  );

(async () => {
  const navegador = await c.abrirNavegador();
  for (const ancho of [375, 1280]) {
    const page = await c.nuevaPagina(navegador, { ancho });
    await c.entrar(page, "dueno@demo.com");
    await page.goto(`${c.APP}/diseno`);
    // (el catálogo muestra un esqueleto de carga a propósito: no se espera a que "termine")
    await page.waitForSelector("text=Barra de acciones");
    const t = await page.locator("main").innerText();
    c.ok(t.includes("Sistema de diseño") && t.includes("Botones") && t.includes("Campos"), `El catálogo carga a ${ancho} px`);
    const problemas = await chicos(page);
    c.ok(problemas.length === 0, `Todo lo tocable del catálogo mide 44 px o más a ${ancho} px ${problemas.join(", ")}`);
    c.ok(await c.sinScrollHorizontal(page), `Catálogo sin scroll horizontal a ${ancho} px`);
    // El error de un campo queda asociado al campo (lectores de pantalla)
    const dni = page.locator("input[inputmode=numeric]");
    c.ok((await dni.getAttribute("aria-invalid")) === "true" && !!(await dni.getAttribute("aria-describedby")), "El campo con error lo anuncia (aria-invalid y aria-describedby)");
    await page.screenshot({ path: `${c.CAPTURAS}/diseno-${ancho}.png`, fullPage: true });
    c.ok(page.errores.length === 0, `Sin errores de JavaScript ${page.errores.join(" ")}`);
    await page.context().close();
  }
  await navegador.close();
  c.terminar();
})();

// Aviso de versión nueva: con la app abierta de una publicación anterior, al volver a la app
// aparece «Versión nueva · Tocá para actualizar»; con la misma versión, nada.
const c = require("./comun.cjs");

(async () => {
  const navegador = await c.abrirNavegador();
  const volverALaApp = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const aviso = (page) => page.getByRole("button", { name: /Versión nueva/ });

  // 1. Misma versión en el navegador y en el servidor: no avisa
  const igual = await c.nuevaPagina(navegador);
  await c.entrar(igual, "dueno@demo.com");
  const publicada = await igual.evaluate(async () => (await (await fetch("/api/version")).json()).version);
  c.ok(typeof publicada === "string" && publicada.length > 0, `/api/version responde la versión publicada (${publicada})`);
  await volverALaApp(igual);
  await igual.waitForTimeout(1000);
  c.ok((await aviso(igual).count()) === 0, "Con la misma versión, no aparece el aviso");
  await igual.close();

  // 2. Se publicó otra versión mientras la app estaba abierta: al volver, avisa
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");
  await page.route("**/api/version", (r) => r.fulfill({ json: { version: "otra-publicacion" } }));
  await volverALaApp(page);
  await aviso(page).waitFor({ timeout: 5000 }).catch(() => {});
  c.ok(await aviso(page).isVisible(), "Al volver a la app con una versión nueva publicada, aparece el aviso");
  c.ok((await aviso(page).innerText()).includes("Tocá para actualizar"), "El aviso dice «Tocá para actualizar»");
  const caja = await aviso(page).boundingBox();
  c.ok(caja.height >= 44, `El aviso se toca cómodo (${Math.round(caja.height)} px)`);
  c.ok(await c.sinScrollHorizontal(page), "Sin scroll horizontal a 375 px con el aviso");
  await page.screenshot({ path: `${c.CAPTURAS}/version-nueva-375.png` });

  // Tocar recarga la app (y vuelve a empezar sin el aviso)
  await page.unroute("**/api/version");
  await Promise.all([page.waitForEvent("load"), aviso(page).click()]);
  await c.texto(page);
  c.ok((await aviso(page).count()) === 0, "Tocar el aviso recarga la app y el aviso desaparece");

  c.ok(page.errores.length === 0, `Sin errores de JavaScript ${page.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

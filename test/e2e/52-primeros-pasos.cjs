// Primeros pasos: la tarjeta «Empezá a usar TrakRoad» del Inicio, a 1280 y a 375 px. Muestra los
// pasos del dueño que carga todo él, lo ya hecho cuenta, el siguiente lleva a su pantalla, se
// tilda sola con los datos, felicita al completarla, y se oculta para siempre. Otra empresa ve lo
// suyo, no lo de Rovirosa.
const c = require("./comun.cjs");

const tarjeta = (page) => page.locator("section[aria-labelledby=titulo-pasos]");
const ROV = "00000000-0000-4000-8000-000000000001";
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";

(async () => {
  const navegador = await c.abrirNavegador();

  // 1 y 2. El dueño demo (sin administrativo): 6 pasos, el seed ya tiene viajes y cobros
  for (const ancho of [1280, 375]) {
    const page = await c.nuevaPagina(navegador, { ancho });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    const t = tarjeta(page);
    c.ok(await t.isVisible(), `${ancho}: aparece la tarjeta`);
    const txt = (await t.innerText()).replace(/\s+/g, " ");
    c.ok(txt.includes("Empezá a usar TrakRoad") && txt.includes("2 de 6"), `${ancho}: dice 2 de 6 (${txt.slice(0, 80)})`);
    c.ok((await t.getByRole("progressbar").getAttribute("aria-valuenow")) === "2", `${ancho}: la barra marca 2`);
    c.ok((await t.locator("li").count()) === 6, `${ancho}: 6 pasos`);
    c.ok(txt.includes("Cargá el primer viaje (hecho)") || (await t.getByText("(hecho)").count()) === 2, `${ancho}: viaje y cobro hechos`);
    c.ok(await c.sinScrollHorizontal(page), `${ancho}: sin scroll horizontal`);
    // Toda la tarjeta entra en el ancho de la pantalla
    const caja = await t.boundingBox();
    c.ok(caja && caja.x >= 0 && caja.x + caja.width <= ancho, `${ancho}: la tarjeta entra en la pantalla`);
    await page.screenshot({ path: `${c.CAPTURAS}/52-pasos-${ancho}.png`, fullPage: false });

    if (ancho === 1280) {
      // El siguiente paso (Face ID) está destacado y lleva a su pantalla
      const sigue = t.locator("a.border-primario");
      c.ok((await sigue.count()) === 1 && (await sigue.innerText()).includes("Activá Face ID"), "el siguiente es Face ID");
      await sigue.click();
      await page.waitForURL(/\/mas\/seguridad/);
      c.ok(true, "Face ID lleva a /mas/seguridad");
    }
    await page.context().close();
  }

  // 3. Se tilda sola con los datos y felicita al completar
  c.sql(`insert into auth.webauthn_credentials (user_id) values ('${DUENO}')`);
  c.sql(`insert into public.suscripciones_push (empresa_id, user_id, endpoint, p256dh, auth)
         values ('${ROV}', '${DUENO}', 'https://fcm.googleapis.com/fcm/send/e2e', '${"a".repeat(60)}', '${"b".repeat(20)}')`);
  c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence)
         select '${ROV}', id, '${"d".repeat(64)}', public.hoy_ar() + 5 from public.viajes where empresa_id = '${ROV}' limit 1`);
  c.sql(`insert into public.recordatorios (empresa_id, cliente_id, enviado_por)
         select '${ROV}', id, '${DUENO}' from public.clientes where empresa_id = '${ROV}' limit 1`);
  {
    const page = await c.nuevaPagina(navegador, { ancho: 375 });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    const txt = (await tarjeta(page).innerText()).replace(/\s+/g, " ");
    c.ok(txt.includes("¡Listo!") && txt.includes("6 primeros pasos"), `completa: felicita (${txt.slice(0, 80)})`);
    await page.screenshot({ path: `${c.CAPTURAS}/52-pasos-listo-375.png` });
    await tarjeta(page).getByRole("button", { name: "Cerrar" }).click();
    await tarjeta(page).waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
    c.ok(!(await tarjeta(page).isVisible()), "Cerrar la saca");
    await page.reload();
    await c.texto(page);
    c.ok(!(await tarjeta(page).isVisible()), "cerrada, no vuelve al recargar");
    await page.context().close();
  }

  // 4. Otra empresa: ve lo suyo (nada hecho), no lo de Rovirosa; Ocultar la saca
  {
    const page = await c.nuevaPagina(navegador, { ancho: 1280 });
    await c.entrar(page, "otra@demo.com");
    await c.texto(page);
    const txt = (await tarjeta(page).innerText()).replace(/\s+/g, " ");
    c.ok(txt.includes("0 de 6"), `otra empresa: 0 de 6 (${txt.slice(0, 60)})`);
    await tarjeta(page).getByRole("button", { name: "Ocultar" }).click();
    // Pide un segundo toque; «No» la deja como estaba
    c.ok(await tarjeta(page).getByText("No vuelve a aparecer").isVisible(), "ocultar pide confirmar");
    await tarjeta(page).getByRole("button", { name: "No", exact: true }).click();
    c.ok(await tarjeta(page).getByRole("button", { name: "Ocultar" }).isVisible(), "«No» vuelve atrás sin ocultar");
    await tarjeta(page).getByRole("button", { name: "Ocultar" }).click();
    await tarjeta(page).getByRole("button", { name: "Sí, ocultar" }).click();
    await tarjeta(page).waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
    await page.reload();
    await c.texto(page);
    c.ok(!(await tarjeta(page).isVisible()), "otra empresa: oculta, no vuelve");
    await page.context().close();
  }

  // 5. Con la funcionalidad apagada para la empresa, no hay tarjeta
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('00000000-0000-4000-8000-000000000002', 'primeros_pasos', false, '${DUENO}')`);
  c.sql(`delete from public.primeros_pasos_ocultos where user_id = 'aaaaaaaa-0000-4000-8000-000000000003'`);
  {
    const page = await c.nuevaPagina(navegador, { ancho: 375 });
    await c.entrar(page, "otra@demo.com");
    await c.texto(page);
    c.ok(!(await tarjeta(page).isVisible()), "apagada: no hay tarjeta");
    await page.context().close();
  }

  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

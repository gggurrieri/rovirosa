// Salud de la plataforma: /api/salud responde, los flujos clave se anotan solos (sin nombres
// ni montos) y la admin ve el bloque "Salud de la plataforma" en /plataforma con Face ID.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // dueña de Rovirosa (demo) en las pruebas

/** Lo anota el servidor después de responder: se espera un poco. */
async function esperarFlujo(flujo) {
  for (let i = 0; i < 40; i++) {
    const n = Number(c.sql(`select count(*) from public.eventos_flujo where flujo = '${flujo}'`));
    if (n > 0) return n;
    await new Promise((r) => setTimeout(r, 250));
  }
  return 0;
}

(async () => {
  // 1. El chequeo de salud: público, sin datos, sin caché
  const r = await fetch(`${c.APP}/api/salud`);
  const cuerpo = await r.json();
  c.ok(r.status === 200 && cuerpo.ok === true && Number.isInteger(cuerpo.base_ms), `/api/salud responde que la base anda (${JSON.stringify(cuerpo)})`);
  c.ok(Object.keys(cuerpo).sort().join() === "base_ms,chequeo_min,ok", "/api/salud no devuelve ningún dato más");
  c.ok(cuerpo.chequeo_min === 9999, "Sin chequeos todavía, lo dice (para el respaldo de GitHub)");
  c.ok((r.headers.get("cache-control") ?? "").includes("no-store"), "/api/salud no queda en caché");

  const navegador = await c.abrirNavegador();
  const page = await c.nuevaPagina(navegador);

  // 2. Iniciar sesión queda medido, con la empresa y el rol (sin nombres)
  await c.entrar(page, "dueno@demo.com");
  c.ok((await esperarFlujo("login")) === 1, "El inicio de sesión quedó medido");
  c.ok(
    c.sql("select empresa_id || ' ' || rol || ' ' || resultado from public.eventos_flujo where flujo = 'login'") ===
      "00000000-0000-4000-8000-000000000001 dueno ok",
    "Con la empresa y el rol de quien entró",
  );

  // 3. La admin ve la salud: un problema abierto, uno resuelto y los flujos
  c.sql("update public.empresas set creado_en = now() - interval '30 days'");
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  c.sql(`insert into public.chequeos_salud (en, objetivo, estado, ms) select now() - g * interval '10 minutes', 'app', 'ok', 400 + g from generate_series(0, 20) g`);
  c.sql("insert into public.alertas_salud (clave, gravedad, texto, desde) values ('flujo_lento:recordatorio', 'leve', '🟠 Lento: \"Recordatorio de cobro\" tarda 4,0 s', now() - interval '20 minutes')");
  c.sql("insert into public.alertas_salud (clave, gravedad, texto, desde, resuelta_en) values ('app_caida', 'grave', '🔴 La app no responde', now() - interval '2 days', now() - interval '2 days' + interval '15 minutes')");
  await c.entrarConFaceID(page);
  await page.goto(`${c.APP}/plataforma`);
  c.ok((await page.getByRole("navigation", { name: "Secciones del backoffice" }).innerText()).includes("hay un problema") || (await c.texto(page)).includes("Salud●"), "La pestaña Salud avisa que hay un problema");
  await page.getByRole("navigation", { name: "Secciones del backoffice" }).getByRole("link", { name: /Salud/ }).click();
  await page.waitForURL(/vista=salud/);
  const t = await c.texto(page);
  c.ok(t.includes("Salud de la plataforma") && t.includes("Anda, pero lento"), "Ve el bloque de salud con su estado");
  c.ok(t.includes("Lento: \"Recordatorio de cobro\" tarda 4,0 s · desde hace 20 min"), "Muestra el problema abierto y desde cuándo");
  c.ok(t.includes("La app no responde") && t.includes("duró 15 min"), "Muestra los problemas de los últimos días y cuánto duraron");
  c.ok(t.includes("Iniciar sesión") && t.includes("Funcionó (24 h)") && t.includes("100 %"), "Muestra los flujos medidos y cuánto funcionó");
  c.ok(t.includes("Telegram sin configurar") && t.includes("Falta configurar el bot"), "Avisa que el bot de Telegram no está configurado");
  c.ok(t.includes("Historial de alertas (30 días)"), "El historial cubre 30 días");

  // 4. Uso del plan: barras de la base y de las fotos
  const uso = page.getByRole("region", { name: "Uso del plan" });
  c.ok((await uso.getByRole("meter").count()) === 2, "Muestra el uso de la base y de las fotos");
  c.ok((await uso.innerText()).includes("de 500 MB"), "Con el límite del plan gratis");

  // 5. Probar Telegram: sin bot avisa que falta configurarlo; con bot manda y queda en la lista
  const tg = page.getByRole("region", { name: "Avisos por Telegram" });
  await tg.getByRole("button", { name: "Mandar un mensaje de prueba por Telegram" }).click();
  await tg.getByText("falta configurar el bot", { exact: false }).last().waitFor();
  c.ok(true, "Sin bot configurado, avisa que falta configurarlo");
  c.sql("insert into vault.decrypted_secrets (name, decrypted_secret) values ('telegram_token', '123:abc'), ('telegram_chat_id', '42')");
  c.sql("update public.avisos_telegram set en = now() - interval '2 minutes'"); // pasó el minuto de espera
  await page.reload();
  await tg.getByRole("button", { name: "Mandar un mensaje de prueba por Telegram" }).click();
  await tg.getByText("Mensaje enviado: fijate en Telegram", { exact: false }).waitFor();
  c.ok(c.sql("select count(*) from net.pedidos where body ->> 'text' like '%Mensaje de prueba%'") === "1", "Sale el pedido a Telegram");
  await page.reload();
  const lista = tg.getByRole("list", { name: "Últimos mensajes" });
  c.ok((await lista.innerText()).replace(/\s+/g, " ").includes("🧪 Mensaje de prueba"), "La prueba aparece en los últimos mensajes");
  await tg.getByRole("button", { name: "Mandar un mensaje de prueba por Telegram" }).click();
  await tg.getByText("Esperá un minuto", { exact: false }).waitFor();
  c.ok(true, "Una segunda prueba enseguida no sale");

  c.ok(await c.sinScrollHorizontal(page), "Sin scroll horizontal a 375 px");
  await page.screenshot({ path: `${c.CAPTURAS}/salud-375.png`, fullPage: true });

  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await c.entrarConFaceID(pc);
  await pc.goto(`${c.APP}/plataforma?vista=salud`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/salud-1280.png`, fullPage: true });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

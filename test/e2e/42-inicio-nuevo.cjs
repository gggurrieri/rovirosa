// Inicio (para todos): saludo, el día en tres números, la plata con lo recuperado primero,
// "Necesita tu atención" en filas compactas y los viajes. La barra para preguntar al asistente
// (prototipo) sale solo para soporte.
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001";

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Sin ser soporte: el Inicio nuevo, sin la barra del asistente
  const comun = await c.nuevaPagina(navegador);
  await c.entrar(comun, "dueno@demo.com");
  await comun.goto(`${c.APP}/`);
  await c.texto(comun);
  c.ok(await comun.getByRole("navigation", { name: "Tu día" }).isVisible(), "Sin ser soporte, también ve el Inicio nuevo");
  c.ok((await comun.getByRole("region", { name: "Lo que te deben" }).count()) === 0, "Ya no está el Inicio viejo");
  c.ok((await comun.getByRole("button", { name: "Preguntale a TrakRoad…" }).count()) === 0, "Sin ser soporte, no hay barra del asistente");
  c.ok((await comun.getByRole("button", { name: /asistente/i }).count()) === 0, "Sin ser soporte, tampoco el ícono flotante");
  await comun.close();

  // 2. Soporte en el celular
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}') on conflict do nothing`);
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");
  await page.goto(`${c.APP}/`);
  await c.texto(page);
  const main = page.locator("main");
  const h1 = await main.getByRole("heading", { level: 1 }).innerText();
  c.ok(/^(Buen día|Buenas tardes|Buenas noches)/.test(h1), `Saluda según la hora (${h1})`);
  c.ok(await page.getByRole("button", { name: "Preguntale a TrakRoad…" }).isVisible(), "Barra para preguntar arriba");
  const dia = await page.getByRole("navigation", { name: "Tu día" }).innerText();
  c.ok(/en viaje/.test(dia) && /sale/.test(dia) && /atrasad/.test(dia), "El día en tres números (salen hoy, en viaje, atrasados)");
  const plata = await page.getByRole("region", { name: "Plata" }).innerText();
  c.ok(plata.startsWith("Recuperado en") && plata.includes("Por cobrar") && plata.includes("Vencido"), "Plata: recuperado primero, después por cobrar y vencido");
  c.ok(await page.getByRole("heading", { name: "Necesita tu atención" }).isVisible(), "Sección «Necesita tu atención»");
  c.ok(await page.getByRole("region", { name: "En viaje" }).isVisible(), "Viajes en curso en filas");

  // El orden en el celular: plata, atención, en viaje
  const y = async (sel) => (await page.locator(sel).first().boundingBox()).y;
  const [yPlata, yAtencion, yCurso] = [await y('[aria-label="Plata"]'), await y("#atencion"), await y("#en-curso")];
  c.ok(yPlata < yAtencion && yAtencion < yCurso, "En el celular: plata, después atención, después en viaje");

  // Un toque en "en viaje" baja a esa sección
  await page.getByRole("navigation", { name: "Tu día" }).getByRole("link", { name: /en viaje/ }).click();
  await page.waitForTimeout(300);
  c.ok(page.url().endsWith("#en-curso"), "Tocar «en viaje» lleva a los viajes en curso");

  c.ok(await c.sinScrollHorizontal(page), "Inicio nuevo sin scroll horizontal a 375 px");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${c.CAPTURAS}/inicio-nuevo-375.png` });
  await page.screenshot({ path: `${c.CAPTURAS}/inicio-nuevo-375-completo.png`, fullPage: true });

  // 3. Computadora: dos columnas
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/`);
  await c.texto(pc);
  const bPlata = await pc.locator('[aria-label="Plata"]').boundingBox();
  const bAtencion = await pc.locator("#atencion").boundingBox();
  c.ok(bAtencion.x > bPlata.x + 100, "Compu: plata a la izquierda y atención a la derecha");
  c.ok(await c.sinScrollHorizontal(pc), "Inicio nuevo sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/inicio-nuevo-1280.png`, fullPage: true });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

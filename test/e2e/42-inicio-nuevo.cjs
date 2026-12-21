// Inicio (para todos): saludo, el día en tres números, la plata (por cobrar y vencido),
// "Necesita tu atención" en filas compactas, los viajes y el resumen del mes (con lo recuperado).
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
  c.ok((await page.getByRole("button", { name: "Preguntale a TrakRoad…" }).count()) === 0, "Sin barra para preguntar: el asistente se abre con el ícono flotante");
  const dia = await page.getByRole("navigation", { name: "Tu día" }).innerText();
  c.ok(/en viaje/.test(dia) && /sale/.test(dia) && /esta semana/.test(dia) && !/atrasad/.test(dia),
    "El día en tres números (salen hoy, en viaje, esta semana); los atrasados van en «Necesita tu atención»");
  const plata = await page.getByRole("region", { name: "Plata" }).innerText();
  c.ok(plata.startsWith("Por cobrar") && plata.includes("Vencido") && !plata.includes("Recuperado"), "Plata: por cobrar grande y vencido; lo recuperado va en el mes");
  const vecesRecuperado = ((await main.innerText()).match(/Recuperado/g) ?? []).length;
  c.ok(vecesRecuperado <= 1, `«Recuperado» no se repite: solo en el resumen del mes (${vecesRecuperado})`);
  c.ok(await page.getByRole("heading", { name: "Necesita tu atención" }).isVisible(), "Sección «Necesita tu atención»");
  c.ok(await page.getByRole("region", { name: "En viaje" }).isVisible(), "Viajes en curso en filas");

  // Orden inteligente en el celular (docs/inicio-orden-inteligente.md): lo urgente de hoy arriba
  const EMPRESA = "00000000-0000-4000-8000-000000000001";
  const enRuta = c.sql(`select id from public.viajes where empresa_id = '${EMPRESA}' and estado = 'en_viaje' order by fecha_salida limit 1`);
  const bloques = { Plata: '[aria-label="Plata"]', Atención: "#atencion", "En viaje": "#en-curso", Próximos: "#proximos" };
  const ordenVisible = async () => {
    await page.goto(`${c.APP}/`);
    await c.texto(page);
    const ys = [];
    for (const [nombre, sel] of Object.entries(bloques)) ys.push([nombre, (await page.locator(sel).first().boundingBox()).y]);
    return ys.sort((a, b) => a[1] - b[1]).map(([n]) => n);
  };
  // La base no deja tocar las fechas de un viaje en curso (proteger_viaje): para preparar los
  // datos de la prueba se saltean los triggers solo en esta sesión de psql.
  const llegada = (expr) => c.sql(`set session_replication_role = replica; update public.viajes set fecha_llegada_estimada = ${expr} where id = '${enRuta}'`);
  const etiquetaEn = async (sel) => page.locator(sel).getByText("Para hoy", { exact: true }).count();

  // Regla 2: un viaje para entregar hoy → «En viaje» arriba, con «Para hoy», y «Entregar» sin bajar
  llegada("public.hoy_ar()");
  let orden = await ordenVisible();
  c.ok(orden[0] === "En viaje", `Para entregar hoy: «En viaje» arriba (${orden.join(", ")})`);
  c.ok((await etiquetaEn("#en-curso")) === 1, "«En viaje» lleva «Para hoy»");
  const entregar = await page.locator("#en-curso a:has-text('Entregar')").first().boundingBox();
  c.ok(entregar.y + entregar.height <= 812 - 64, `«Entregar» se ve al abrir, sin bajar (y=${Math.round(entregar.y)})`);
  await page.screenshot({ path: `${c.CAPTURAS}/inicio-orden-entregar-hoy.png` });

  // Un viaje largo no sube antes del día de entrega: hay cobros → «Necesita tu atención» arriba, sin etiqueta
  llegada("public.hoy_ar() + 5");
  orden = await ordenVisible();
  c.ok(orden[0] === "Atención", `Llega en 5 días y hay cobros: «Necesita tu atención» arriba (${orden.join(", ")})`);
  c.ok((await page.getByText("Para hoy", { exact: true }).count()) === 0, "Por cobranza no lleva «Para hoy»");

  // Regla 1: un viaje que debía salir ayer gana, aunque haya otro para entregar hoy
  llegada("public.hoy_ar()");
  c.sql(`set role authenticated; set request.jwt.claim.sub = '${GABI}';
    select public.crear_viaje(gen_random_uuid(), '${c.dias(-1)}', null, 'Buenos Aires', 'Pinamar', null, 'ARS',
      (select id from public.unidades where nombre = 'Camioneta'), null, null,
      jsonb_build_array(jsonb_build_object('cliente_id', (select id from public.clientes where nombre like 'Juan Pérez%'),
        'vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', '600', 'chasis', upper(left(md5(random()::text), 17))), 'precio_centavos', 100000)))`);
  orden = await ordenVisible();
  c.ok(orden[0] === "Atención" && (await etiquetaEn("#atencion")) === 1, `Viaje atrasado: «Necesita tu atención» arriba con «Para hoy» (${orden.join(", ")})`);
  await page.screenshot({ path: `${c.CAPTURAS}/inicio-orden-atrasado.png` });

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
  c.ok(bPlata.x > bAtencion.x + 100 && bAtencion.width > bPlata.width, "Compu: lo que hay que hacer en la columna ancha (izquierda); la plata a la derecha");
  c.ok(bAtencion.y < 400 && bPlata.y < 400, "Compu: atención y plata se ven al abrir, sin bajar");
  c.ok(await c.sinScrollHorizontal(pc), "Inicio nuevo sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/inicio-nuevo-1280.png`, fullPage: true });

  for (const p of [page, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();

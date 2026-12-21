// La configuración es del dueño: el administrativo no la ve en los menús, no puede guardarla
// y sigue cargando viajes con las tarifas, unidades y choferes que cargó el dueño.
const c = require("./comun.cjs");

c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a5', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-000000000001', 'Administrativo demo', 'administrativo') on conflict do nothing`);

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Computadora: sin Configuración en el menú lateral; por link directo, un aviso y no el formulario
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "administra@demo.com");
  await pc.goto(`${c.APP}/`);
  await c.texto(pc);
  const menu = await pc.locator("nav[aria-label='Secciones (computadora)']").innerText();
  c.ok(!menu.includes("Configuración") && menu.includes("Viajes"), "El menú lateral del administrativo no tiene Configuración");
  for (const ruta of ["/configuracion", "/configuracion/tarifas", "/configuracion/empresa"]) {
    await pc.goto(`${c.APP}${ruta}`);
    const t = await c.texto(pc);
    c.ok(t.includes("los cambia el dueño") && (await pc.locator("main form").count()) === 0, `${ruta}: aviso para el administrativo, sin formulario`);
  }
  c.ok(await c.sinScrollHorizontal(pc), "El aviso no tiene scroll horizontal a 1280 px");

  // 2. Celular: el menú Más no muestra el grupo Empresa
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "administra@demo.com");
  await cel.goto(`${c.APP}/mas`);
  const mas = await c.texto(cel);
  c.ok(!mas.includes("Configuración") && !mas.includes("Exportar todos los datos"), "Más no muestra Configuración ni el grupo Empresa al administrativo");

  // 3. Sigue cargando viajes con la tarifa del dueño
  await cel.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(cel);
  await cel.click("button:has-text('Buenos Aires → Rosario')");
  await cel.locator("input[type=date]").first().fill(c.dias(3));
  await cel.click("button:has-text('Mosquito 1')");
  await cel.fill("input[aria-label='Cliente del auto 1']", "juan");
  await cel.click("button:has-text('Juan Pérez')");
  await cel.fill("input[aria-label='Marca del auto 1']", "Audi");
  await cel.fill("input[aria-label='Modelo del auto 1']", "TT");
  await cel.fill("input[aria-label='Patente del auto 1']", "AE271AA");
  const precio = await cel.inputValue("input[aria-label='Precio del auto 1']");
  await Promise.all([cel.waitForURL(/\/viajes\/[0-9a-f-]{36}\?creado=1/), cel.click("button[type=submit]")]);
  c.ok(precio !== "" && precio !== "0", `El administrativo carga un viaje con la tarifa del dueño (precio ${precio})`);

  // 4. El dueño sí ve Configuración
  const dueno = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(dueno, "dueno@demo.com");
  await dueno.goto(`${c.APP}/configuracion`);
  const td = await c.texto(dueno);
  c.ok(td.includes("Tarifas") && !td.includes("los cambia el dueño"), "El dueño entra a Configuración como siempre");

  c.ok([pc, cel, dueno].every((p) => p.errores.length === 0), "Sin errores de JavaScript");
  await navegador.close();
  c.terminar();
})();

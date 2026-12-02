// Los campos de plata se formatean mientras se escribe: punto de miles y coma decimal.
const c = require("./comun.cjs");

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Nuevo viaje: el precio se agrupa con puntos al tipear
  await cel.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(cel);
  const precio = cel.locator("input[aria-label='Precio del auto 1']");
  await precio.fill("");
  await precio.pressSequentially("5000000");
  c.ok((await precio.inputValue()) === "5.000.000", `Precio tipeado 5000000 → ${await precio.inputValue()}`);
  await precio.pressSequentially(",5");
  c.ok((await precio.inputValue()) === "5.000.000,5", `Decimales con coma → ${await precio.inputValue()}`);
  await precio.fill("");
  await precio.pressSequentially("1500.");
  c.ok((await precio.inputValue()) === "1.500,", `Un punto tipeado al final es la coma decimal → ${await precio.inputValue()}`);
  c.ok((await precio.getAttribute("inputmode")) === "decimal", "Teclado numérico en el celular");

  // 2. Registrar pago: mismo formato y se guarda bien
  await cel.goto(`${c.APP}/cobros/nuevo`);
  await c.texto(cel);
  const monto = cel.locator("#monto");
  await monto.pressSequentially("1250000");
  c.ok((await monto.inputValue()) === "1.250.000", `Monto del pago → ${await monto.inputValue()}`);

  // 3. Tarifa (formulario sin estado): arranca formateada y formatea al tipear
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/configuracion/tarifas/nueva`);
  await c.texto(pc);
  const tarifa = pc.locator("input[name=precio]");
  await tarifa.pressSequentially("950000");
  c.ok((await tarifa.inputValue()) === "950.000", `Precio de tarifa → ${await tarifa.inputValue()}`);

  c.ok([cel, pc].every((p) => p.errores.length === 0), "Sin errores de JavaScript");
  await navegador.close();
  c.terminar();
})();

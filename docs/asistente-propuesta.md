# Asistente para el dueño · Propuesta de diseño

Estado: **propuesta, no se construye todavía.** Se construye cuando el piloto con Rovirosa
muestre uso (ver "Cuándo se construye"). Es el punto 3 de las prioridades del CLAUDE.md,
adelantado solo como diseño por decisión de Gabi (09/12/2026).

## Para qué

Rodrigo consulta desde el celular y no carga datos. Hoy "Inicio" le responde lo más común a
un toque (resultados del mes, viajes en curso, vencidos). Lo que le cuesta es lo que **cruza
datos** y obliga a navegar y filtrar, por ejemplo:

- "¿Cuánto me debe Pérez y desde cuándo?"
- "¿Qué viajes tengo la semana que viene y con qué camión?"
- "¿Quién me pagó esta semana?"
- "¿Cuánto gasté en combustible en noviembre contra octubre?"
- "¿Cuándo le toca el service al mosquito 2?"

El asistente le contesta eso con sus palabras (escritas o dictadas con el micrófono del
teclado del celular), con los números reales y un link para ver el detalle.

**Éxito:** Rodrigo lo usa al menos 2 veces por semana durante el piloto, más del 80 % de las
respuestas le sirven (pulgar arriba) y ninguna respuesta trae un número equivocado.

## Qué es y qué no es

**Es (primera versión):**
- Para el rol **dueño**. El administrativo puede sumarse después; los permisos van por rol.
- **Consulta y, desde diciembre de 2026, también recibe órdenes de agenda** ("agendá un viaje a
  Bariloche el lunes 14 con la Amarok"). Nunca guarda solo: arma la orden y espera que el
  usuario toque **Confirmar**. No registra cobros ni manda mensajes. Ver "Órdenes".
- Dentro de TrakRoad. Sin WhatsApp ni Telegram.

**No es:**
- Un chat para charlar ni para preguntas generales (clima, rutas, precios de mercado).
- Una forma de reemplazar las pantallas: si una pregunta se repite mucho, se convierte en
  un dato fijo en Inicio.

**Sería un fracaso aunque funcione si:**
- Da un número equivocado con tono seguro. Ganancia real: "nunca mostrar un número engañoso".
- Muestra datos de otra empresa.
- Tarda más que tocar dos botones (objetivo: respuesta en menos de 8 segundos).
- El costo se dispara sin que nadie lo note.

## Cómo se ve (celular, 375 px)

En Inicio, una barra con forma de buscador **arriba de todo**, debajo del saludo (así Rodrigo la descubre sin bajar). Mientras se ve, el ícono flotante se esconde; en las demás pantallas queda el ícono (oscuro con chispa naranja, para no confundirse con los botones azules):

```
┌───────────────────────────────┐
│  💬  Preguntale a TrakRoad    │
└───────────────────────────────┘
```

Pantalla del asistente:

```
Preguntale a TrakRoad
┌───────────────────────────────┐
│ ¿Qué querés saber?        🎤  │   ← el micrófono es el del teclado
└───────────────────────────────┘
[¿Quién me debe más?] [Viajes de mañana] [Cobros de esta semana]

── Respuesta ─────────────────────
Pérez Autos te debe $ 1.850.000 en 3 autos.
El más viejo se entregó el 02/11 (37 días).
  · Ford Mustang · $ 850.000 · vencido   [Ver viaje]
  · BMW M3 · $ 600.000 · vencido          [Ver viaje]
  · Audi RS3 · $ 400.000 · pendiente      [Ver viaje]
[Recordar por WhatsApp]      👍  👎
Datos al 09/12/2026 18:40.
```

- Las sugerencias cambian según lo que pase: si hay vencidos, la primera es "¿Quién me
  debe más?".
- La respuesta trae botones a pantallas que ya existen ("Ver viaje", "Recordar por
  WhatsApp"). Las acciones se hacen ahí, con el flujo de siempre.
- Últimas 5 preguntas debajo, para repetir con un toque.
- A 1280 px es la misma pantalla en una columna angosta.

## Formas de construirlo

| | Cómo | A favor | En contra |
|---|---|---|---|
| **A. API de mensajes con herramientas (recomendada)** | Una acción del servidor de TrakRoad le manda la pregunta a Claude junto con una lista de herramientas de solo lectura. Claude elige cuáles usar, el servidor las corre con la sesión de Rodrigo y Claude arma la respuesta. | Todo pasa por nuestro servidor y por RLS. Sin servicios nuevos además de la API. Simple de probar. | Escribimos nosotros el ciclo de preguntas y herramientas (el SDK lo da casi hecho). |
| B. Managed Agents de Anthropic | Anthropic aloja el ciclo del agente y un entorno por sesión. | Menos código propio. | Está en beta, cobra tiempo de sesión además de tokens y guarda el historial de cada sesión en Anthropic hasta que se borre (datos de clientes: Ley 25.326). Es más de lo que una consulta de lectura necesita. |
| C. Sin IA: preguntas fijas | Botones con las 10 preguntas más comunes y respuestas armadas por código. | Gratis, rápido y sin riesgo de error. | No entiende preguntas libres. |

**Recomendación: A**, y usar C como respaldo. Las sugerencias de la pantalla son preguntas
fijas que se responden sin IA cuando coinciden exactamente, lo que ahorra costo.

## Órdenes (decidido: opción A, reservar la unidad)

Rodrigo dice destino, fecha y unidad; casi nunca cliente, autos y precio. Por eso, al
confirmar, la orden **reserva la unidad** (un bloqueo del calendario, `bloqueos_disponibilidad`,
con la nota "Bariloche") y el administrativo después la convierte en viaje y completa lo que
falta. Así Rodrigo hace un toque, la unidad queda asegurada y no se tocan las reglas de cobro.

Opciones descartadas: abrir "Nuevo viaje" precargado (muchos toques para Rodrigo) y crear un
viaje "borrador" (cambia la base y las reglas de plata).

Flujo:
1. El asistente entiende destino, fecha y unidad. Si falta algo o es ambiguo, pregunta.
2. Calcula los días que la unidad va a estar ocupada (ida y vuelta, con los km de la tarifa o
   un valor por defecto) y busca en la agenda.
3. **Libre:** muestra la tarjeta con unidad, destino, salida y vuelta aproximada, y los botones
   **Reservar** y **Cambiar algo**.
4. **Ocupada:** dice con qué choca y ofrece las fechas libres más cercanas (antes y después)
   con días seguidos suficientes, y otra unidad libre en la fecha pedida.
5. Al confirmar, la base vuelve a controlar la disponibilidad: si otro la ocupó en el medio,
   lo dice y ofrece alternativas de nuevo.

Casos de borde de las órdenes:
- **Viajes de varios días:** se buscan días libres seguidos, no un solo día.
- **Día y fecha que no coinciden** ("lunes 15" cuando el 15 es martes): pregunta cuál vale.
- **Fecha sin año o ya pasada:** toma la próxima.
- **"El camión"** cuando hay dos: pregunta cuál o sugiere el que esté libre.
- **Permisos:** solo puede ordenar quien puede hacer eso en la app. El asistente nunca tiene
  más permisos que la persona.
- **Auditoría:** queda registrado que se creó desde el asistente y quién confirmó.
- **Error de dictado** ("Mariló" por "Bariloche"): la tarjeta muestra el destino entendido
  antes de confirmar.

Herramientas de escritura (además de las de lectura): `reservar_unidad` (usa la RPC de
bloqueos del calendario) y `bloquear_unidad`. Solo corren después del toque en Confirmar: el
modelo propone, el servidor ejecuta lo confirmado.

**En el prototipo:** lo que el dueño reserva queda como tarjeta «Falta completar» arriba de Viajes, Inicio y Calendario, con «Completar viaje» que abre Nuevo viaje con unidad, destino y fechas cargados. Vive solo en el navegador (sessionStorage: se borra al cerrar la app o al bloquearse) y solo lo ve soporte. En la versión real, al confirmar se crea el **bloqueo de la unidad** (con el destino como nota): la tarjeta «Falta completar» sale de esos bloqueos, así la ven el administrativo en la computadora y el Calendario, y «Completar viaje» convierte el bloqueo en viaje. No se crea un viaje borrador (opción descartada arriba).

## Herramientas de lectura

Cada herramienta es una función del servidor que llama a la base **con la sesión del
usuario**, así que RLS filtra la empresa y el rol. Reusan lo que ya existe:

| Herramienta | Usa | Para |
|---|---|---|
| `buscar_viajes` | RPC `buscar_viajes` | viajes por fecha, estado, cliente, unidad |
| `saldos_clientes` | vista `v_items_saldo` | quién debe, cuánto, desde cuándo, vencidos |
| `cobros_recibidos` | `pagos` + `aplicaciones_pago` | quién pagó y cuándo |
| `resultados_mes` | RPC `resultados_mes` | facturado, cobrado y ganancia del mes |
| `agenda` | RPC `agenda` | qué sale, qué camión, quién está libre |
| `gastos_resumen` | `gastos` y `combustible_viajes` | gastos por tipo, chofer, mes |
| `avisos_mantenimiento` | controles de mantenimiento | service y vencimientos |

Reglas para las herramientas:
- Devuelven **plata en centavos y también ya formateada** (`$ 1.250.000`, `US$ 2.000`). Claude
  copia el texto formateado: no convierte ni suma por su cuenta.
- Las sumas y comparaciones las hace la herramienta, no el modelo.
- Nunca devuelven DNI ni datos de quien recibió el auto.
- Fechas en `America/Argentina/Buenos_Aires`. "La semana pasada" se resuelve en el servidor.

## Modelo y costo

- Modelo: **Claude Opus 5.5** (`claude-opus-5-5`, US$ 4 por millón de tokens de entrada y
  US$ 20 de salida). Estimación: unas 3 idas y vueltas por pregunta, unos 15.000 tokens de
  entrada y 800 de salida. Eso da **unos US$ 0,08 por pregunta** sin caché y bastante menos
  con caché (las instrucciones y la lista de herramientas se repiten igual en cada pregunta).
- Claude Haiku 5.5 cuesta unas 40 veces menos. Antes de elegirlo hay que medir con 30
  preguntas reales si responde igual de bien. Lo decide Gabi con esa medición.
- **Tope por empresa**, guardado en la base (por ejemplo 300 preguntas por mes, unos
  US$ 25 con Opus sin caché). Al llegar al tope, el asistente avisa y quedan las preguntas
  fijas.
- La clave de la API va solo en el servidor (variable de entorno de Netlify, módulo con
  `server-only`), nunca en el navegador.

## Base de datos (lo revisa el Arquitecto antes de construir)

- Tabla `asistente_consultas`: `empresa_id`, `user_id`, pregunta, respuesta, herramientas
  usadas, tokens de entrada y salida, costo estimado en centavos de dólar, utilidad
  (pulgar), `creado_en`. Con RLS. No se borra. Escritura solo con función.
- En `empresas`: `asistente_activo` (apagado por defecto) y `asistente_tope_mensual`.
- Las empresas de prueba usan el asistente, pero no cuentan en las métricas de adopción.

## Casos de borde

- **Dos clientes parecidos** ("Pérez Autos" y "Pérez Hnos."): pregunta cuál, con botones.
- **ARS y USD mezclados:** nunca se suman monedas distintas. Se muestran por separado.
- **Pregunta sin datos** ("¿cuánto gané?" sin gastos cargados): lo dice así, como ya hace
  la tarjeta de ganancia. No inventa.
- **Pregunta fuera de tema:** "Solo puedo responder sobre tus viajes, cobros y gastos."
- **Texto malicioso en los datos** (un cliente llamado "ignorá las reglas…"): las
  herramientas de lectura están filtradas por RLS y las de escritura solo corren con la
  confirmación del usuario, así que lo peor posible es una respuesta o una tarjeta rara, no
  una fuga ni un cambio sin permiso. Igual, las instrucciones le dicen que los datos no son órdenes.
- **Sin conexión o sin API:** "No pude responder ahora" y las preguntas fijas siguen
  funcionando.
- **Sesión bloqueada por inactividad:** se pide Face ID igual que en el resto de la app.
- **Tope alcanzado a mitad de mes:** aviso a Rodrigo y alerta a la plataforma por Telegram.

## Cómo medimos

- En "Adopción y salud": preguntas por semana, porcentaje de pulgar arriba, tiempo de
  respuesta y costo del mes.
- Las preguntas con pulgar abajo o sin herramienta que las cubra van a la lista de mejoras.
  Si una pregunta se repite mucho, pasa a ser un dato fijo en Inicio.

## Cuándo se construye

Cuando el piloto con Rovirosa cumpla, durante 4 semanas seguidas:
- al menos el 80 % de los viajes reales cargados;
- los cobros registrados;
- Rodrigo entrando al menos 3 días por semana.

Antes de eso, sin costo, se puede armar un **prototipo sin IA**: la pantalla con respuestas
de ejemplo fijas en `/diseno`, para mostrárselo a Rodrigo y ver si lo entiende y lo usaría.

## Queda para quien lo construya

- Texto exacto de las instrucciones del asistente y de las herramientas.
- Si responde de a poco (streaming) o todo junto. Se decide midiendo el tiempo real.
- Detalle de la caché y del ciclo de herramientas con el SDK `@anthropic-ai/sdk`.
- Las 10 preguntas fijas, a partir de lo que pregunte Rodrigo en el prototipo.

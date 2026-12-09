# Inicio con orden inteligente (propuesta)

Estado: **propuesta, falta el OK de Gabi.** No toca la base de datos.

## Problema

El Inicio tiene un orden fijo: Plata → Necesita tu atención → En viaje → El mes → Próximos.
En el celular, cuando hay cobros para reclamar, el botón «Entregar» de un viaje en curso queda
unos 420 px abajo: terminar un viaje lleva 2 toques en vez de 1. Lo más urgente del día no
siempre está arriba.

## Idea

El orden se arma solo según **lo que pasa hoy** y **quién mira**. Sin configuración y sin
toques extra: el usuario no tiene que hacer nada.

## Bloques

| Bloque | Qué tiene |
|---|---|
| **Plata** | Recuperado en el mes, Por cobrar, Vencido |
| **Atención** | Viajes que no salieron, Para reclamar por WhatsApp, Para que llames vos, avisos de combustible y de mantenimiento |
| **En viaje** | Viajes en ruta con «Entregar» |
| **El mes** | Resultados del mes |
| **Próximos** | Próximos 7 días con «Empezó» |
| **¿Quién está libre?** | Link al calendario (solo en el celular) |

Arriba de todo, siempre igual: saludo, fecha, barra del asistente (solo soporte) y «Tu día».

## Reglas

### Celular (el puesto de Rodrigo: operar el día)

Se elige **qué bloque va primero** con la primera regla que se cumpla:

1. **Hay un viaje que debía salir y no salió** → **Atención** primero (tiene «Empezó» y «Reprogramar»).
2. **Hay un viaje para entregar hoy**, es decir, en ruta y con llegada estimada hoy o antes, o
   sin llegada cargada → **En viaje** primero.
3. **Sale un viaje hoy** → **Próximos** primero.
4. **Hay cobros para reclamar o llamar** → **Atención** primero.
5. **Nada de lo anterior** → **Plata** primero, con lo recuperado como refuerzo positivo.

Después del primero, el resto mantiene el orden base: Plata → Atención → En viaje → Próximos →
El mes → ¿Quién está libre?. Los bloques vacíos van al final y se achican (en Próximos: «Sin
viajes programados»).

**Por qué la regla 2 mira la llegada y no solo «en ruta»:** un viaje a Bariloche de 5 días no
tiene que tapar la plata los 5 días; sube recién el día que hay que entregar.

### Computadora (el puesto del administrativo: controlar)

**Dos columnas fijas**, como hoy: a la izquierda Plata y El mes, a la derecha Atención, En
viaje y Próximos. En la computadora todo entra sin bajar, y un orden que cambia confunde a
quien lo mira 8 horas por día.

### Por rol

- **Dueño:** reglas de arriba.
- **Administrativo:** las mismas reglas, salvo la 3 (no es quien saca el camión): para él
  pesan más los cobros.
- Los permisos no cambian: sigue viendo solo lo que su rol permite. Los avisos de combustible y
  de mantenimiento siguen siendo solo para el dueño.

## Para que no desoriente

- **Una señal de por qué subió:** el bloque que sube por las reglas 1 a 3 lleva una etiqueta
  chica, por ejemplo «Para hoy». Así el cambio no parece un error.
- **Estable en el día:** el orden se calcula al abrir. No salta mientras el usuario está
  mirando. Después de tocar «Empezó» o «Entregar», la página se recarga con el orden nuevo, que
  es lo esperable.
- **«Tu día» sigue siendo el atajo:** los tres números llevan a su bloque estén donde estén.

## Casos de borde

- **Todo vacío (empresa nueva):** Plata primero, con «Cargá tu primer viaje» en Próximos.
- **Muchos viajes en ruta para entregar hoy:** En viaje primero con todos, ordenados por llegada.
- **Viaje atrasado y viaje para entregar el mismo día:** gana el atrasado (regla 1). Su fila
  está en Atención y se ve sin bajar. «Tu día» lleva a En viaje con un toque.
- **Viaje que llega hoy, cargado sin fecha de llegada:** cuenta como para entregar. Sin dato,
  es mejor mostrarlo de más que esconderlo.
- **Dueño que usa la computadora:** se ve el orden de la computadora. Las reglas van por
  ancho de pantalla, no por dispositivo, y los permisos siguen por rol.
- **Lectores de pantalla:** el orden lo elige el servidor, pero se aplica con `order-*` de CSS,
  porque la computadora necesita dos columnas fijas con el mismo HTML. En el celular, un lector
  de pantalla lee en el orden de la computadora. Se acepta para el piloto; «Tu día» lleva a cada
  bloque con un toque.

## Cómo se construye

- **Lógica pura** en `lib/inicio.ts`: `ordenarBloques({ atrasados, enCurso, proximos, recordar,
  llamar, hoy, rol })` devuelve la lista de bloques y cuál lleva «Para hoy». Va con pruebas
  unitarias, una por regla y por caso de borde.
- **Datos:** se suma `fecha_llegada_estimada` a la consulta de viajes de Inicio. La columna ya
  existe, **no hace falta migración**.
- **Pantalla:** el servidor calcula el orden y pone a cada bloque su clase `order-N` en el
  celular (`lg:order-none` en la computadora, que sigue con dos columnas).
- **Empresa sin viajes próximos:** «Próximos» muestra «Sin viajes programados. Cargá un viaje →».
- **Pruebas de punta a punta:** un escenario por regla en el celular, el ensayo de la demo
  («Entregar» se ve sin bajar cuando hay que entregar hoy) y 1280 px sin cambios.

## Cómo medimos si funcionó

- **Toques para entregar desde Inicio:** de 2 pasa a 1 el día de la entrega.
- **Entregas firmadas desde Inicio** frente a entregas desde el detalle del viaje. Hay que
  revisar si `eventos_flujo` ya registra desde dónde se entró; si no, se agrega.
- **Recordatorios por WhatsApp por semana:** no tienen que bajar. Si bajan, las reglas
  esconden la cobranza y hay que ajustarlas.

## Fuera de alcance

- Que cada usuario ordene los bloques a mano. Se reevalúa después del piloto, y en ese caso
  con flechas ↑↓ en Más, no arrastrando.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Dueño (Rodrigo, primer cliente):** usa el celular para consultar resultados y viajes y para acciones rápidas (comienzo y fin de viaje, reclamar un cobro). Poco amigo de la tecnología: si algo le lleva más de 30 segundos, deja de usarlo. La adopción es el riesgo número uno.
- **Administrativo:** gestiona desde la computadora. Carga y edita viajes, registra cobros con su comprobante y controla con grillas y filtros.
- **Chofer:** sin usuario. Recibe un link de entrega sin login, válido para un viaje, que no muestra precios ni cobros, para dejar la constancia con firma.
- **Clientes de la transportista** (más adelante): link de seguimiento sin login.

## Product Purpose

TrakRoad (rovirosa es solo el nombre del primer cliente) es un sistema de gestión para transportistas de autos. Su primer objetivo es que no se escape plata: registrar cobros, ver lo vencido y reclamarlo con un toque por WhatsApp. La métrica norte es cuánto se recuperó. Después vienen bajar costos (gastos y consumo) y mostrar la ganancia real, solo cuando haya gastos cargados.

## Positioning

Hecho para transportistas de autos de alto valor (carrera, 0 km, colección; hasta USD 250.000): el precio y el cobro van por auto, no por viaje, porque un viaje lleva autos de varios clientes; un pago puede cubrir varios autos y un auto cobrarse en varios pagos; la entrega deja constancia con nombre, DNI y firma de quien recibe. Multi-empresa desde el día 1, para venderlo a otras transportistas.

## Operating Context

- Rovirosa, José C. Paz (Buenos Aires): 2 camiones mosquito (8 a 9 autos), 1 camioneta con carro (1 auto), 2 choferes; unos 15 viajes por mes por Argentina y países limítrofes.
- Rodrigo usa la app en la ruta, a veces al sol y con una mano; el administrativo, en la oficina con la compu.
- WhatsApp es el canal con los clientes. Hoy los pagos no se registran y los pedidos llegan desordenados por WhatsApp.
- Estados de viaje: programado, en retiro, en viaje, entregado, cerrado; reprogramado y cancelado. Estados de cobro por auto: pendiente, parcial, pagado y vencido (pasados los días de vencimiento de la empresa).

## Capabilities and Constraints

- Una sola web responsive: toda pantalla se prueba a 375 px y a 1280 px. Los permisos van por rol, nunca por dispositivo.
- Español rioplatense en la interfaz ("cargá", "guardá"). Formato argentino: `$ 1.250.000`, `23/11/2026`, zona horaria de Buenos Aires.
- Presupuesto cero: solo servicios gratis; nada pago (mapas, SMS, WhatsApp API, IA) sin aprobación.
- Nada se borra: los pagos se anulan con motivo y todo queda en la auditoría.
- Datos personales (Ley 25.326): de quien recibe un auto se guarda nombre y DNI, sin foto del documento.
- Hay datos de demostración ficticios; nunca presentarlos como clientes reales.

## Brand Commitments

- El producto se llama TrakRoad (marca pendiente de verificación en el INPI). Rovirosa aparece solo como nombre de empresa, nunca como nombre de la herramienta.
- Voz: textos cortos, concretos, en rioplatense; las acciones dicen exactamente qué pasa.
- No debe notarse que la interfaz fue hecha con IA.

## Evidence on Hand

- Datos de demostración: empresa "Rovirosa (demo)" con 12 viajes, 22 autos y 15 pagos (`supabase/seed.sql`) e historia de 6 meses (`supabase/demo/historia_6_meses.sql`). Todos ficticios y marcados como tales.
- No hay testimonios, clientes publicables, precios de venta ni métricas de uso reales todavía: no inventarlos.

## Product Principles

1. Primero la plata: lo que se debe y lo vencido tiene que verse antes que cualquier otra cosa.
2. Cada pantalla se mide en toques y segundos; las acciones de Rodrigo salen en un toque cuando se puede.
3. Configurable, no a medida: tarifas, unidades, reglas y plazos son datos de cada empresa.
4. Nunca un número engañoso: márgenes y ganancia solo cuando hay datos que los sostengan.

## Accessibility & Inclusion

WCAG AA: texto con contraste de 4,5:1 o más; objetivos táctiles de 44 px o más (acción principal en el celular de 56 px); legible al sol.

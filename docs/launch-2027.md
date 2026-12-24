# Piloto para la primera rentadora

## Qué hay hoy

El panel web **Plataforma** muestra las empresas donde la cuenta actual es propietaria o administradora. Incluye flota activa, plan, mensualidad, vencimiento e historial de pagos de suscripción. Los límites de vehículos son orientativos. Los pagos se registran después de recibirlos y no generan cargos.

Los precios iniciales de V8 son sugerencias. La mensualidad se puede ajustar por empresa. Los pagos de suscripción se guardan separados de los pagos de alquiler.

## Antes de vender

Este panel es un piloto local. Los administradores de una empresa todavía pueden modificar su propia ficha de suscripción. Antes de cobrar a clientes necesitamos separar la administración de la plataforma de la gestión de cada rentadora. La vista actual muestra empresas administradas por la cuenta y no todas las empresas de la plataforma. Tampoco cobra automáticamente, aplica límites de plan ni emite facturas fiscales.

Preparar una base reproducible para PostgreSQL alojado. Las migraciones V2 a V8 requieren las tablas originales de empresas, usuarios y vehículos. Ensayar la migración con una copia antes de trasladar datos reales. Completar el expediente de fotos y videos, el modo oscuro y las comprobaciones operativas. Ensayar la recuperación de una copia de respaldo.

## Oferta sugerida para el piloto

| Oferta | Precio sugerido | Alcance |
| --- | --- | --- |
| Inicial | DOP 2,900 al mes | Hasta 15 vehículos como referencia comercial |
| Crecimiento | DOP 5,900 al mes | Hasta 50 vehículos como referencia comercial |
| Puesta en marcha | DOP 5,000 una vez | Carga inicial de flota, configuración y capacitación |

Son precios propuestos para probar la oferta. Confirmar cantidad de vehículos, horas de soporte, trabajo de importación y funciones necesarias con la primera rentadora. Acordar el alcance y revisar la tarifa al terminar el piloto. Cotizar aparte integraciones y cargas grandes.

## Presupuesto de alojamiento

Render publica servicios web de pago desde USD 7 al mes y PostgreSQL administrado desde USD 6 al mes más USD 0.30 por GB al mes. Su ejemplo con 5 GB suma USD 14.50 antes de otros recursos. Java puede necesitar una instancia mayor. Presupuestar por separado almacenamiento de fotos y videos, tráfico, dominio, respaldos, soporte e impuestos. Como reserva inicial de planificación se sugieren USD 35–80 al mes para un piloto pequeño. El costo real depende del uso y de los servicios elegidos.

## Referencias

- [Precios de Rentgine](https://www.rentgine.net/en/pricing) publica USD 79 al mes para hasta 10 vehículos.
- [Precios de Renthub](https://www.renthubsoftware.com/en/car-rental-software-and-cloud-management/cloud-software-pricing-car-rental-management/) publica EUR 45 al mes más EUR 1 a 4 por vehículo.
- [Alojamiento de API en Render](https://render.com/hosting/apis) muestra un ejemplo de costo web y base de datos.
- [PostgreSQL en Render](https://render.com/hosting/postgresql) publica precios de cómputo y almacenamiento.

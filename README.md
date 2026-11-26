# CaletaZA — Ecosistema Móvil B2B y Trazabilidad Pesquera

Aplicación móvil (PWA) *Offline-First* para el registro de desembarques artesanales (DPA Pucusana y Chorrillos), validación normativa automática (**PRODUCE / SANIPES**), Marketplace B2B con custodia **Escrow (Izipay API REST V4)**, logística por QR y Pasaporte Digital ciudadano (**ODS 14**).

## Características Principales

- **Balanza de Muelle (`ROLE_DOCK_OPERATOR`)**: Registro *Offline-First* con `IndexedDB`, modo alto contraste para sol directo, 14 embarcaciones artesanales con buscador por matrícula y emisión de etiquetas QR.
- **Marketplace B2B (`ROLE_RESTAURANT_BUYER`)**: Catálogo en tiempo real con descuento dinámico por frescura (>4h), filtros por caleta/especie/embarcación y pagos integrados con **Izipay Formulario Incrustado (Yape / Tarjetas)**.
- **Logística de Frío (`ROLE_LOGISTICS`)**: Confirmación de recojo y entrega en cocina con liberación automática del Escrow (**92%** pescador / **8%** plataforma).
- **Pasaporte QR Público (`GUEST`)**: Ficha verificable de origen, talla mínima, veda y bitácora inmutable encadenada con **SHA-256**.
- **Panel Normativo (`ROLE_ADMIN`)**: Control de vedas PRODUCE en tiempo real y bitácora de transacciones/IPN Izipay.

## Despliegue en DigitalOcean + Coolify

1. En **Coolify**, crea un nuevo recurso **Application** conectado a este repositorio (`Dorian-devw/CaletaZA`).
2. Selecciona **Build Pack: Dockerfile** (puerto expuesto: `3001`).
3. Configura las siguientes **Environment Variables** en Coolify:
   - `PORT=3001`
   - `IZIPAY_SHOP_ID=...`
   - `IZIPAY_API_PASSWORD=...`
   - `IZIPAY_PUBLIC_KEY=...`
   - `IZIPAY_HMAC_KEY=...`
   - `IZIPAY_ENDPOINT=https://api.micuentaweb.pe/api-payment/V4/Charge/CreatePayment`
4. *(Opcional)* Para persistir la base de datos SQLite entre despliegues, monta un volumen en `/app/server/caletaza.db` o `/app/server`.
5. En tu **Back Office Vendedor de Izipay → Reglas de notificaciones**, configura la URL IPN:
   `https://<tu-dominio>/api/v1/webhooks/izipay`

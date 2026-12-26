# Rental API

Backend for the Rental system. Current stack: Spring Boot 4.2.0, Java 25, Maven and PostgreSQL 17.

## Run locally

1. Start PostgreSQL and make sure database `rental_db` contains the project schema.
2. Check `src/main/resources/application.properties` for the local datasource settings.
3. Apply pending SQL migrations in order. For a new local database with the existing company and vehicle schema, run V2 through V12 from `src/main/resources/db/migration` with `psql -d rental_db -f <migration-file>`. Apply each migration only once.
4. In a terminal at the project root, run:

   ```bash
   ./mvnw spring-boot:run
   ```

The API listens at `http://localhost:8080`. The JWT signing key has a local development default. Before using the app outside local development, set `RENTAL_JWT_SECRET` to a private random value of at least 32 bytes.

## Web interface

With the API running, open `http://localhost:8080` in a browser and sign in. The interface includes a dashboard, vehicle management, customers, and reservations. It is served by Spring Boot from `src/main/resources/static`, so no separate frontend server or install step is needed.

## Authentication

### Register an account and its first company

`POST /api/v1/auth/register`

```json
{
  "fullName": "Your Name",
  "email": "you@example.com",
  "password": "at-least-8-characters",
  "companyName": "Rental Company",
  "country": "DO"
}
```

Registration creates a user, a company and an active `OWNER` membership, then returns a one-hour Bearer token and the new company ID. Passwords are stored with BCrypt.

### Log in

`POST /api/v1/auth/login`

```json
{
  "email": "you@example.com",
  "password": "at-least-8-characters"
}
```

### Activate the existing demo owner (one time)

The seeded `propietario@rentaldemo.com` account has a placeholder password in the current database. To activate it locally without creating another company:

1. Stop the API. In the terminal where you will restart it, set temporary secrets and run it:

   ```bash
   export RENTAL_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
   echo "Copy this temporary bootstrap secret: $RENTAL_BOOTSTRAP_SECRET"
   export RENTAL_JWT_SECRET="$(openssl rand -hex 32)"
   ./mvnw spring-boot:run
   ```

2. From another terminal on the same Mac, call the one-time local endpoint using the secret printed in the server terminal and a private password:

   ```bash
   curl -X POST http://localhost:8080/api/v1/auth/bootstrap \\
     -H "Content-Type: application/json" \\
     -H "X-Bootstrap-Secret: YOUR_TEMPORARY_SECRET" \\
     -d '{"email":"propietario@rentaldemo.com","password":"YOUR_NEW_PASSWORD"}'
   ```

The endpoint only works from the same computer, only for an OWNER whose stored password is one of the known placeholders (`HASH` or `HASH_DE_PRUEBA_NO_USAR`), and only once per account. It returns a normal access token. After activation, stop the server and unset `RENTAL_BOOTSTRAP_SECRET`; the account can then log in normally. Keep `RENTAL_JWT_SECRET` private and stable while the API is running.

### List companies available to the signed-in user

`GET /api/v1/auth/companies`

Send `Authorization: Bearer <accessToken>`. The response includes each active company membership, its ID, name and role.

### Manage company members

Only `OWNER` and `ADMIN` users can read memberships or add a registered user:

- `GET /api/v1/companies/{companyId}/members`
- `POST /api/v1/companies/{companyId}/members`

The request body is `{"email":"employee@example.com","role":"EMPLOYEE"}`. Owners can add `ADMIN` or `EMPLOYEE`; admins can add employees only. The invited person must register first, then they can select the new company from `/api/v1/auth/companies`.

## Vehicles

All vehicle routes require a valid Bearer token and an `X-Company-Id` header. The API checks that the signed-in user has an active membership in that company before accessing vehicles.

`EMPLOYEE` memberships are read-only for vehicles. `OWNER` and `ADMIN` memberships can create, update and deactivate vehicles.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/v1/vehicles` | List company vehicles |
| GET | `/api/v1/vehicles/{id}` | Get a vehicle |
| POST | `/api/v1/vehicles` | Create a vehicle |
| PUT | `/api/v1/vehicles/{id}` | Update a vehicle |
| DELETE | `/api/v1/vehicles/{id}` | Soft-delete (sets status to `INACTIVE`) |

For create/update, the `companyId` in the JSON body must match `X-Company-Id`. Keep the bearer token private. Never commit the production signing key.

## Customers

Customer routes require `Authorization: Bearer <accessToken>` and `X-Company-Id`. Any active company member can list, view, create, or update customers. Only `OWNER` or `ADMIN` can deactivate a customer. Deactivation is logical and keeps customer history available for future reservations.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/v1/customers` | List customers for the selected company |
| GET | `/api/v1/customers/{id}` | Get a customer |
| POST | `/api/v1/customers` | Register a customer |
| PUT | `/api/v1/customers/{id}` | Update an active customer |
| DELETE | `/api/v1/customers/{id}` | Deactivate a customer |

Create/update JSON fields: `fullName` (required), `email`, `phone`, `driverLicenseNumber`, `driverLicenseCountry` (two-letter code), and `driverLicenseExpiresOn` (`YYYY-MM-DD`). The optional email, phone, and license fields may be omitted or sent as `null`.

## Reservations

Reservations require an active company membership and the `X-Company-Id` header. An active customer and active vehicle must belong to that same company. Reservation times must include a UTC offset, such as `2030-08-01T10:00:00-04:00`. The system stores the vehicle's current daily rate and currency as a price snapshot. Partial 24-hour periods round up to a full rental day.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/v1/reservations` | List company reservations; optional `?status=CONFIRMED` or `?status=CANCELLED` |
| GET | `/api/v1/reservations/{id}` | Get a reservation |
| POST | `/api/v1/reservations` | Confirm a reservation if the vehicle is available |
| POST | `/api/v1/reservations/{id}/cancel` | Cancel a reservation (OWNER/ADMIN) |

Create JSON example:

```json
{
  "customerId": "CUSTOMER_UUID",
  "vehicleId": "VEHICLE_UUID",
  "startsAt": "2030-08-01T10:00:00-04:00",
  "endsAt": "2030-08-03T10:00:00-04:00",
  "note": "Airport pickup"
}
```

Overlapping confirmed time ranges for the same vehicle are rejected with `409 Conflict`. Time ranges treat the end as exclusive, so another reservation may begin exactly when one ends.

## Vehicle handover and return

Apply `src/main/resources/db/migration/V4__rental_handover.sql` to databases already using V3. From the Reservas screen, select **Entregar** for a confirmed reservation or **Devolver** for a rental in progress. Enter the odometer reading in the vehicle's unit, the fuel percentage and optional notes. The vehicle mileage is updated on each operation. The history button shows the recorded handover and return.

The corresponding endpoints are `POST /api/v1/reservations/{id}/pickup` and `POST /api/v1/reservations/{id}/return`. Both accept JSON such as `{"mileage": 12500, "fuelPercent": 75, "notes": "Sin daños visibles"}`. A vehicle can have only one rental in progress at a time, and the return reading cannot be lower than the recorded reading.

## Payments and deposits

Apply `V5__rental_payments.sql` after V4. The payments button on a reservation shows the total, amount paid, outstanding balance, held deposit and movement history. Record rental payments, payment refunds, deposits and deposit returns in the reservation currency. Deposits are tracked separately from rental payments. Refunds cannot exceed the amount held or paid. A confirmed reservation with outstanding payments or deposits must be refunded before cancellation.

Use `GET` or `POST /api/v1/reservations/{id}/payments`. A POST accepts `{"type":"PAYMENT","method":"CASH","amount":100,"note":"Pago inicial"}`. Supported types are `PAYMENT`, `PAYMENT_REFUND`, `DEPOSIT` and `DEPOSIT_REFUND`. Methods are `CASH`, `CARD`, `TRANSFER` and `OTHER`. These records track payments made elsewhere and do not charge a card.

## Reports and printable receipts

Open **Reportes** to view reservations by pickup date and payment movements by recording date. Totals are grouped by currency. The report accepts a period of up to one year through `GET /api/v1/reports/operations?from=...&until=...`, with offset date-times and an exclusive end.

In a reservation's payment history, select **Imprimir comprobante** for a recorded movement. The browser opens its print dialog, where the receipt can also be saved as a PDF. This is an internal record, not a fiscal invoice.

## Reservation payment plans

Apply `V6__reservation_payment_plans.sql` after V5. In **Ver pagos**, a confirmed reservation without rental payments can use **Reserva con depósito** to record an advance against the rental total, or **Reserva rápida** to save payment on pickup or record the full amount received now. The booking advance reduces the outstanding balance. The separate deposit movements in the payment form represent refundable security deposits.

## Reservation panels

**Reservas activas** shows confirmed and in-progress rentals. **Reservas completadas** shows completed rentals. Cancelled reservations remain available under **Ver canceladas**. Each row shows the rental total and outstanding balance. The reservation form accepts pickup and return dates and calculates the rental days and estimated total. The return column displays the rental duration.

## Company appearance

Apply `V7__company_appearance.sql` after V6. The company owner can open **Ajustes**, choose a suggested color or enter a hexadecimal color, and save it for the selected company. Other members see that company's appearance when they open its workspace.

## Platform subscriptions

### Local global dashboard

The web **Plataforma** view includes a company card with activity, subscription, payment history and tickets. Ticket search and status filters are available there. It currently covers companies administered by the signed-in account.

The local global dashboard also includes a read-only company detail dialog and ticket filters across all companies.

With PostgreSQL running and the migrations applied, run `python3 scripts/platform_dashboard.py --open` from the project root. This generates and opens a read-only snapshot of all companies in `target/platform-dashboard/index.html`. It includes logos, fleet counts, plans, expiry dates and monthly subscription receipts. Run the command again to refresh the snapshot. The dashboard is local and is not published by the web application.

Apply `V8__platform_subscriptions.sql` after V7. The **Plataforma** panel shows companies managed by the current account, suggested plans, expiry dates and manually recorded subscription payments. It does not collect money. See [the pilot launch plan](docs/launch-2027.md) for pricing assumptions and remaining work before a paid launch.

Apply `V9__company_logo.sql` after V8. In **Ajustes**, the company owner can select a photo or file, or use the device camera where supported, preview it and save or remove the logo. The logo appears in the company workspace and the platform panel. Images are resized to a maximum of 512 pixels per side. The interface also offers a personal light, dark or system theme, saved in the current browser.

## Handover media

Apply `V10__reservation_media.sql` after V9. After recording pickup or return, open **Ver entrega y devolución** in the reservation history to add photos or videos for that operation. The history also opens automatically after recording an operation. Files can be selected from the device or captured with a supported camera. JPG, PNG, WebP, MP4, MOV and WebM are supported up to 25 MB per file. Playback depends on the device's supported codecs.

The pilot stores file contents in PostgreSQL. Include them in database backups and monitor database growth. For larger deployments, plan separate object storage for media.

## Tickets

Después de aplicar V11 y V12, la sección **Tickets** permite reportar errores, sugerir mejoras y solicitar funciones. También permite consultar cotizaciones y registrar decisiones. **Plataforma** muestra los tickets de las empresas administradas por la cuenta. Los eventos quedan en el historial.

En esta etapa el operador local registra las condiciones y el importe de una cotización desde la raíz del proyecto. El ID completo aparece en el tablero global local generado con `python3 scripts/platform_dashboard.py --open`.

```bash
python3 scripts/manage_change_request.py quote ID --amount 1500 --note "Alcance y condiciones"
python3 scripts/manage_change_request.py review ID --note "Error recibido para revisión"
python3 scripts/manage_change_request.py complete ID --note "Resultado del cambio"
```

Un ticket debe estar en revisión o aprobado antes de marcarlo como completado. Las operaciones del operador se realizan localmente por ahora.

## Reservas completadas eliminadas de la lista

Aplica `V13__archive_completed_reservations.sql` después de V12. Los propietarios y administradores pueden quitar reservas completadas de la lista y recuperarlas en **Reservas completadas → Ver eliminadas**. Los pagos, evidencias y reportes históricos se conservan.
# Preparación para Vercel

El repositorio incluye `Dockerfile.vercel`, `vercel.json` y un perfil `cloud` para PostgreSQL alojado. El contenedor escucha en el puerto 80. La integración de contenedores de Vercel utiliza su entorno de ejecución de funciones.

Para una base PostgreSQL nueva, el perfil ejecuta la migración inicial de `src/main/resources/db/cloud-migration`. La estructura incluye los planes iniciales y no copia clientes, reservas ni archivos de la base local. Las próximas migraciones de nube deben añadirse a ese directorio con una versión nueva.

La conexión de datos del perfil `cloud` utiliza `DATABASE_URL`, proporcionada por la integración de Neon. La instalación del contenedor y el arranque con la configuración de producción aún requieren verificación en Vercel. La comprobación local del empaquetado sin la configuración de desarrollo detectó un parámetro de aplicación pendiente.

El perfil de nube limita los archivos a 4 MB por solicitud. Las fotos y videos mayores necesitan una integración de almacenamiento externo antes de habilitarse en este entorno. La versión local conserva su límite de 25 MB.

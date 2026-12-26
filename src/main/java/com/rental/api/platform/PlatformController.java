package com.rental.api.platform;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/platform")
public class PlatformController {

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;

    public PlatformController(JdbcTemplate jdbc, PasswordEncoder passwordEncoder) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
    }

    // 1. Resumen global, todas las rentadoras y todos los tickets
    @GetMapping("/overview")
    public Map<String, Object> overview() {
        long totalCompanies = jdbc.queryForObject("SELECT COUNT(*) FROM companies", Long.class);
        long activeVehicles = jdbc.queryForObject(
                "SELECT COUNT(*) FROM vehicles WHERE operational_status = 'ACTIVE'", Long.class);
        long openTickets = jdbc.queryForObject(
                "SELECT COUNT(*) FROM company_change_requests WHERE status NOT IN ('COMPLETED', 'DECLINED')", Long.class);
        BigDecimal subscriptionRevenue = jdbc.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM subscription_payments", BigDecimal.class);
        BigDecimal commercialRevenue = jdbc.queryForObject(
                "SELECT COALESCE(SUM(amount_received), 0) FROM commercial_requests WHERE amount_received IS NOT NULL", BigDecimal.class);

        var companies = jdbc.query("""
                SELECT c.id, c.name, c.country, c.email, c.created_at,
                       (SELECT u.email FROM company_memberships cm
                        JOIN users u ON u.id = cm.user_id
                        WHERE cm.company_id = c.id AND cm.role = 'OWNER' AND cm.status = 'ACTIVE'
                        ORDER BY cm.created_at LIMIT 1) AS owner_email,
                       (SELECT COUNT(*) FROM vehicles v WHERE v.company_id = c.id AND v.operational_status <> 'INACTIVE') AS vehicle_count,
                       cs.plan_code, cs.monthly_amount, cs.status AS subscription_status, cs.paid_through
                FROM companies c
                LEFT JOIN company_subscriptions cs ON cs.company_id = c.id
                ORDER BY c.created_at DESC
                """, (rs, row) -> new CompanyGlobalItem(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("country"),
                rs.getString("email"),
                rs.getString("owner_email"),
                rs.getInt("vehicle_count"),
                rs.getString("plan_code"),
                rs.getBigDecimal("monthly_amount"),
                rs.getString("subscription_status"),
                rs.getObject("paid_through", LocalDate.class)
        ));

        var tickets = jdbc.query("""
                SELECT r.id, r.company_id, c.name AS company_name, r.category, r.title,
                       r.description, r.status, r.quote_amount, r.quote_notes, r.created_at, r.updated_at
                FROM company_change_requests r
                JOIN companies c ON c.id = r.company_id
                ORDER BY r.created_at DESC
                """, (rs, row) -> new TicketGlobalItem(
                rs.getObject("id", UUID.class),
                rs.getObject("company_id", UUID.class),
                rs.getString("company_name"),
                rs.getString("category"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getString("status"),
                rs.getBigDecimal("quote_amount"),
                rs.getString("quote_notes"),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("updated_at", OffsetDateTime.class)
        ));

        var monthlyRevenue = jdbc.query("""
                WITH months AS (
                    SELECT generate_series(
                        date_trunc('month', timezone('America/Santo_Domingo', now())) - interval '5 months',
                        date_trunc('month', timezone('America/Santo_Domingo', now())),
                        interval '1 month')::date AS month
                )
                SELECT m.month, COALESCE(SUM(p.amount), 0) AS amount
                FROM months m LEFT JOIN subscription_payments p
                  ON p.paid_on >= m.month AND p.paid_on < (m.month + interval '1 month')::date
                GROUP BY m.month ORDER BY m.month
                """, (rs, row) -> new RevenueMonth(rs.getObject("month", LocalDate.class), rs.getBigDecimal("amount")));
        var recentActivity = jdbc.query("""
                SELECT * FROM (
                    SELECT 'COMPANY' AS kind, c.name AS title, 'Rentadora registrada' AS detail,
                           NULL::numeric AS amount, c.created_at AT TIME ZONE 'UTC' AS occurred_at
                    FROM companies c
                    UNION ALL
                    SELECT 'REQUEST', r.company_name, 'Solicitud comercial recibida',
                           NULL::numeric, r.created_at FROM commercial_requests r
                    UNION ALL
                    SELECT 'PAYMENT', c.name, 'Pago de suscripción',
                           p.amount, p.created_at FROM subscription_payments p
                    JOIN companies c ON c.id = p.company_id
                    UNION ALL
                    SELECT 'TICKET', r.title, c.name, NULL::numeric, r.created_at::timestamptz
                    FROM company_change_requests r JOIN companies c ON c.id = r.company_id
                ) activity ORDER BY occurred_at DESC LIMIT 8
                """, (rs, row) -> new DashboardActivity(rs.getString("kind"), rs.getString("title"),
                rs.getString("detail"), rs.getBigDecimal("amount"),
                rs.getObject("occurred_at", OffsetDateTime.class)));

        return Map.of(
                "metrics", Map.of(
                        "totalCompanies", totalCompanies,
                        "activeVehicles", activeVehicles,
                        "openTickets", openTickets,
                        "subscriptionRevenue", subscriptionRevenue,
                        "commercialRevenue", commercialRevenue,
                        "totalBalance", subscriptionRevenue.add(commercialRevenue)
                ),
                "companies", companies,
                "tickets", tickets,
                "monthlyRevenue", monthlyRevenue,
                "recentActivity", recentActivity
        );
    }

    // 2. Crear nueva rentadora, usuario propietario, membresía OWNER y plan inicial
    @PostMapping("/companies")
    @Transactional
    public CompanyGlobalItem createCompany(@RequestBody CreateCompanyRequest body) {
        if (body.companyName() == null || body.companyName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El nombre de la rentadora es obligatorio");
        }
        if (body.ownerFullName() == null || body.ownerFullName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El nombre del propietario es obligatorio");
        }
        if (body.ownerEmail() == null || body.ownerEmail().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El correo del propietario es obligatorio");
        }

        String companyName = body.companyName().trim();
        String country = (body.country() == null || body.country().isBlank())
                ? "DO"
                : body.country().trim().toUpperCase(Locale.ROOT);
        String ownerName = body.ownerFullName().trim();
        String ownerEmail = body.ownerEmail().trim().toLowerCase(Locale.ROOT);

        var existingUsers = jdbc.query(
                "SELECT id FROM users WHERE lower(email) = ?",
                (rs, row) -> rs.getObject("id", UUID.class),
                ownerEmail
        );

        UUID userId;
        if (existingUsers.isEmpty()) {
            if (body.ownerPassword() == null || body.ownerPassword().trim().length() < 8) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "La contraseña inicial debe tener al menos 8 caracteres para un usuario nuevo");
            }
            userId = UUID.randomUUID();
            jdbc.update(
                    "INSERT INTO users (id, email, password_hash, full_name, is_platform_admin) VALUES (?, ?, ?, ?, false)",
                    userId, ownerEmail, passwordEncoder.encode(body.ownerPassword().trim()), ownerName
            );
        } else {
            userId = existingUsers.getFirst();
        }

        UUID companyId = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO companies (id, name, email, country) VALUES (?, ?, ?, ?)",
                companyId, companyName, ownerEmail, country
        );

        jdbc.update(
                "INSERT INTO company_memberships (company_id, user_id, role, status) VALUES (?, ?, 'OWNER', 'ACTIVE')",
                companyId, userId
        );

        String planCode = (body.planCode() == null || body.planCode().isBlank())
                ? null
                : body.planCode().trim().toUpperCase(Locale.ROOT);
        BigDecimal monthlyAmount = null;
        String subscriptionStatus = null;
        LocalDate paidThrough = null;

        if (planCode != null) {
            var plans = jdbc.query(
                    "SELECT monthly_amount FROM platform_plans WHERE code = ?",
                    (rs, row) -> rs.getBigDecimal("monthly_amount"),
                    planCode
            );
            if (plans.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Plan inválido: " + planCode);
            }
            monthlyAmount = plans.getFirst();
            subscriptionStatus = "ACTIVE";
            paidThrough = body.paidThrough() != null ? body.paidThrough() : LocalDate.now().plusDays(30);

            jdbc.update("""
                    INSERT INTO company_subscriptions (company_id, plan_code, monthly_amount, status, paid_through)
                    VALUES (?, ?, ?, ?, ?)
                    """, companyId, planCode, monthlyAmount, subscriptionStatus, paidThrough);
        }

        return new CompanyGlobalItem(
                companyId, companyName, country, ownerEmail, ownerEmail,
                0, planCode, monthlyAmount, subscriptionStatus, paidThrough
        );
    }

    // 3. Editar datos, plan y vigencia de una rentadora
    @PutMapping("/companies/{id}")
    @Transactional
    public Map<String, Object> updateCompany(
            @PathVariable UUID id,
            @RequestBody UpdateCompanyRequest body) {
        if (body.name() == null || body.name().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El nombre es obligatorio");
        }
        String name = body.name().trim();
        String country = (body.country() == null || body.country().isBlank())
                ? "DO"
                : body.country().trim().toUpperCase(Locale.ROOT);
        String email = (body.email() == null || body.email().isBlank()) ? null : body.email().trim().toLowerCase(Locale.ROOT);

        int updated = jdbc.update(
                "UPDATE companies SET name = ?, country = ?, email = ? WHERE id = ?",
                name, country, email, id
        );
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Rentadora no encontrada");
        }

        String planCode = (body.planCode() == null || body.planCode().isBlank())
                ? null
                : body.planCode().trim().toUpperCase(Locale.ROOT);

        if (planCode != null) {
            var plans = jdbc.query(
"SELECT monthly_amount FROM platform_plans WHERE code = ?",
(rs, row) -> rs.getBigDecimal("monthly_amount"),
planCode
);
if (plans.isEmpty()) {
throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Plan inválido: " + planCode);
}
BigDecimal amount = plans.getFirst();
String subStatus = (body.subscriptionStatus() == null || body.subscriptionStatus().isBlank())
? "ACTIVE"
: body.subscriptionStatus().trim().toUpperCase(Locale.ROOT);
LocalDate paidThrough = body.paidThrough() != null ? body.paidThrough() : LocalDate.now().plusDays(30);
jdbc.update("""
INSERT INTO company_subscriptions (company_id, plan_code, monthly_amount, status, paid_through, updated_at)
VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
ON CONFLICT (company_id) DO UPDATE SET
plan_code = EXCLUDED.plan_code,
monthly_amount = EXCLUDED.monthly_amount,
status = EXCLUDED.status,
paid_through = EXCLUDED.paid_through,
updated_at = CURRENT_TIMESTAMP
""", id, planCode, amount, subStatus, paidThrough);
}
return Map.of("id", id, "updated", true);
}
// 4. Eliminar rentadora (limpia membresías, suscripciones y tickets asociados)
@DeleteMapping("/companies/{id}")
@Transactional
public Map<String, Object> deleteCompany(@PathVariable UUID id) {
try {
jdbc.update("DELETE FROM company_change_events WHERE request_id IN (SELECT id FROM company_change_requests WHERE company_id = ?)", id);
jdbc.update("DELETE FROM company_change_requests WHERE company_id = ?", id);
jdbc.update("DELETE FROM subscription_payments WHERE company_id = ?", id);
jdbc.update("DELETE FROM company_subscriptions WHERE company_id = ?", id);
jdbc.update("DELETE FROM company_memberships WHERE company_id = ?", id);
int deleted = jdbc.update("DELETE FROM companies WHERE id = ?", id);
if (deleted == 0) {
throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Rentadora no encontrada");
}
return Map.of("id", id, "deleted", true);
} catch (DataIntegrityViolationException ex) {
throw new ResponseStatusException(HttpStatus.CONFLICT,
"No se puede eliminar porque esta rentadora ya tiene vehículos, clientes o reservas operativas.");
}
}
// 5. Crear o actualizar planes comerciales
@PostMapping("/plans")
@Transactional
public PlanItem upsertPlan(@RequestBody PlanRequest body) {
if (body.code() == null || body.code().isBlank() || body.name() == null || body.name().isBlank()) {
throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Código y nombre del plan son obligatorios");
}
if (body.monthlyAmount() == null || body.monthlyAmount().compareTo(BigDecimal.ZERO) <= 0) {
throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El monto mensual debe ser mayor a 0");
}
if (body.suggestedVehicles() <= 0) {
throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La flota sugerida debe ser mayor a 0");
}
String code = body.code().trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]", "_");
String name = body.name().trim();
jdbc.update("""
INSERT INTO platform_plans (code, name, monthly_amount, suggested_vehicles)
VALUES (?, ?, ?, ?)
ON CONFLICT (code) DO UPDATE SET
name = EXCLUDED.name,
monthly_amount = EXCLUDED.monthly_amount,
suggested_vehicles = EXCLUDED.suggested_vehicles
""", code, name, body.monthlyAmount(), body.suggestedVehicles());
return new PlanItem(code, name, body.monthlyAmount(), body.suggestedVehicles());
}
// 6. Consultar solicitudes comerciales y planes reales
@GetMapping("/commercial-requests")
public Map<String, Object> commercialRequests() {
var plans = jdbc.query(
"SELECT code, name, monthly_amount, suggested_vehicles FROM platform_plans ORDER BY monthly_amount ASC",
(rs, row) -> new PlanItem(
rs.getString("code"),
rs.getString("name"),
rs.getBigDecimal("monthly_amount"),
rs.getInt("suggested_vehicles")
));
var records = jdbc.query("""
SELECT id, company_name, contact_name, phone, email, plan_code,
status, amount_received, paid_on, paid_through, note, created_at, updated_at
FROM commercial_requests
ORDER BY created_at DESC
""", (rs, row) -> mapCommercialRequest(rs));
return Map.of("plans", plans, "records", records);
}
// 7. Guardar seguimiento comercial y devolver el registro actualizado
@PutMapping("/commercial-requests/{id}")
@Transactional
public CommercialRequestItem updateCommercialRequest(
@PathVariable UUID id,
@RequestBody CommercialRequestUpdate body) {
String status = body.status() == null ? "REQUESTED" : body.status().trim().toUpperCase(Locale.ROOT);
String planCode = (body.planCode() == null || body.planCode().isBlank())
? null
: body.planCode().trim().toUpperCase(Locale.ROOT);
String note = (body.note() == null || body.note().isBlank()) ? null : body.note().trim();
int updated = jdbc.update("""
UPDATE commercial_requests
SET plan_code = ?,
status = ?,
amount_received = ?,
paid_on = ?,
paid_through = ?,
note = ?,
updated_at = CURRENT_TIMESTAMP
WHERE id = ?
""",
planCode, status, body.amountReceived(), body.paidOn(), body.paidThrough(), note, id);
if (updated == 0) {
throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Solicitud comercial no encontrada");
}
jdbc.update("""
INSERT INTO commercial_request_events (id, request_id, status, note)
VALUES (?, ?, ?, ?)
""", UUID.randomUUID(), id, status, note);
return jdbc.queryForObject("""
SELECT id, company_name, contact_name, phone, email, plan_code,
status, amount_received, paid_on, paid_through, note, created_at, updated_at
FROM commercial_requests
WHERE id = ?
""", (rs, row) -> mapCommercialRequest(rs), id);
}
// 8. Gestionar tickets globales desde el panel web
@PostMapping("/tickets/{id}/status")
@Transactional
public Map<String, Object> updateTicket(
@PathVariable UUID id,
@RequestBody TicketActionRequest body) {
String status = body.status().trim().toUpperCase(Locale.ROOT);
String note = (body.note() == null || body.note().isBlank()) ? null : body.note().trim();
int updated = jdbc.update("""
UPDATE company_change_requests
SET status = ?,
quote_amount = COALESCE(?, quote_amount),
quote_notes = COALESCE(?, quote_notes),
updated_at = CURRENT_TIMESTAMP
WHERE id = ?
""", status, body.quoteAmount(), note, id);
if (updated == 0) {
throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Ticket no encontrado");
}
jdbc.update("""
INSERT INTO company_change_events (id, request_id, status, note)
VALUES (?, ?, ?, ?)
""", UUID.randomUUID(), id, status, note);
return Map.of("id", id, "status", status);
}
private CommercialRequestItem mapCommercialRequest(java.sql.ResultSet rs) throws java.sql.SQLException {
return new CommercialRequestItem(
rs.getObject("id", UUID.class),
rs.getString("company_name"),
rs.getString("contact_name"),
rs.getString("phone"),
rs.getString("email"),
rs.getString("plan_code"),
rs.getString("status"),
rs.getBigDecimal("amount_received"),
rs.getObject("paid_on", LocalDate.class),
rs.getObject("paid_through", LocalDate.class),
rs.getString("note"),
rs.getObject("created_at", OffsetDateTime.class),
rs.getObject("updated_at", OffsetDateTime.class)
);
}
public record CreateCompanyRequest(
String companyName,
String country,
String ownerFullName,
String ownerEmail,
String ownerPassword,
String planCode,
LocalDate paidThrough) {}
public record UpdateCompanyRequest(
String name,
String country,
String email,
String planCode,
String subscriptionStatus,
LocalDate paidThrough) {}
public record PlanRequest(
String code,
String name,
BigDecimal monthlyAmount,
int suggestedVehicles) {}
public record CompanyGlobalItem(
UUID id, String name, String country, String email, String ownerEmail,
int vehicleCount, String planCode, BigDecimal monthlyAmount,
String subscriptionStatus, LocalDate paidThrough) {}
public record TicketGlobalItem(
UUID id, UUID companyId, String companyName, String category, String title,
String description, String status, BigDecimal quoteAmount, String quoteNotes,
OffsetDateTime createdAt, OffsetDateTime updatedAt) {}
public record PlanItem(String code, String name, BigDecimal monthlyAmount, int suggestedVehicles) {}
public record RevenueMonth(LocalDate month, BigDecimal amount) {}
public record DashboardActivity(String kind, String title, String detail, BigDecimal amount, OffsetDateTime occurredAt) {}
public record CommercialRequestItem(
UUID id, String companyName, String contactName, String phone, String email,
String planCode, String status, BigDecimal amountReceived, LocalDate paidOn,
LocalDate paidThrough, String note, OffsetDateTime createdAt, OffsetDateTime updatedAt) {}
public record CommercialRequestUpdate(
String planCode, String status, BigDecimal amountReceived,
LocalDate paidOn, LocalDate paidThrough, String note) {}
public record TicketActionRequest(String status, BigDecimal quoteAmount, String note) {}
}

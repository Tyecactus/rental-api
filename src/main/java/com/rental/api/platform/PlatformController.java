package com.rental.api.platform;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/platform")
public class PlatformController {

    private final JdbcTemplate jdbc;

    public PlatformController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/overview")
    public Map<String, Object> overview() {
        var plans = jdbc.query(
                "SELECT code, name, monthly_amount, suggested_vehicles FROM platform_plans ORDER BY monthly_amount ASC",
                (rs, row) -> new PlanItem(
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getBigDecimal("monthly_amount"),
                        rs.getInt("suggested_vehicles")
                ));

        var companies = jdbc.query("""
                SELECT c.id, c.name, c.country, c.email,
                       (SELECT COUNT(*) FROM vehicles v WHERE v.company_id = c.id AND v.operational_status = 'ACTIVE') AS vehicle_count,
                       (SELECT COUNT(*) FROM reservations r WHERE r.company_id = c.id AND r.archived_at IS NULL) AS reservation_count,
                       cs.plan_code, cs.monthly_amount, cs.status AS subscription_status, cs.paid_through
                FROM companies c
                LEFT JOIN company_subscriptions cs ON cs.company_id = c.id
                ORDER BY c.created_at DESC
                """, (rs, row) -> {
            UUID companyId = rs.getObject("id", UUID.class);
            String subStatus = rs.getString("subscription_status");
            LocalDate paidThrough = rs.getObject("paid_through", LocalDate.class);

            SubscriptionItem sub = null;
            if (subStatus != null && paidThrough != null) {
                boolean overdue = "ACTIVE".equals(subStatus) && paidThrough.isBefore(LocalDate.now());
                sub = new SubscriptionItem(
                        rs.getString("plan_code"),
                        rs.getBigDecimal("monthly_amount"),
                        subStatus,
                        paidThrough,
                        overdue
                );
            }

            var payments = jdbc.query("""
                    SELECT id, amount, paid_on, covers_through, method, note
                    FROM subscription_payments
                    WHERE company_id = ?
                    ORDER BY paid_on DESC, created_at DESC
                    """, (prs, prow) -> new PaymentItem(
                    prs.getObject("id", UUID.class),
                    prs.getBigDecimal("amount"),
                    prs.getObject("paid_on", LocalDate.class),
                    prs.getObject("covers_through", LocalDate.class),
                    prs.getString("method"),
                    prs.getString("note")
            ), companyId);

            return new CompanyGlobalItem(
                    companyId,
                    rs.getString("name"),
                    rs.getString("country"),
                    rs.getInt("vehicle_count"),
                    rs.getInt("reservation_count"),
                    sub,
                    payments
            );
        });

        var tickets = jdbc.query("""
                SELECT r.id, r.company_id, c.name AS company_name, r.category, r.title,
                       r.description, r.status, r.quote_amount, r.quote_notes, r.created_at, r.updated_at
                FROM company_change_requests r
                JOIN companies c ON c.id = r.company_id
                ORDER BY r.created_at DESC
                """, (rs, row) -> {
            UUID ticketId = rs.getObject("id", UUID.class);
            var events = jdbc.query("""
                    SELECT status, note, created_at
                    FROM company_change_events
                    WHERE request_id = ?
                    ORDER BY created_at ASC
                    """, (ers, erow) -> new TicketEventItem(
                    ers.getString("status"),
                    ers.getString("note"),
                    ers.getObject("created_at", OffsetDateTime.class)
            ), ticketId);

            return new TicketGlobalItem(
                    ticketId,
                    rs.getObject("company_id", UUID.class),
                    rs.getString("company_name"),
                    rs.getString("category"),
                    rs.getString("title"),
                    rs.getString("description"),
                    rs.getString("status"),
                    rs.getBigDecimal("quote_amount"),
                    rs.getString("quote_notes"),
                    rs.getObject("created_at", OffsetDateTime.class),
                    rs.getObject("updated_at", OffsetDateTime.class),
                    events
            );
        });

        BigDecimal subscriptionRevenue = jdbc.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM subscription_payments", BigDecimal.class);
        BigDecimal commercialRevenue = jdbc.queryForObject(
                "SELECT COALESCE(SUM(amount_received), 0) FROM commercial_requests WHERE amount_received IS NOT NULL", BigDecimal.class);

        return Map.of(
                "plans", plans,
                "companies", companies,
                "tickets", tickets,
                "totalBalance", subscriptionRevenue.add(commercialRevenue)
        );
    }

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

    @PutMapping("/commercial-requests/{id}")
    @Transactional
    public CommercialRequestItem updateCommercialRequest(
            @PathVariable UUID id,
            @RequestBody CommercialRequestUpdate body) {
        String status = body.status() == null ? "REQUESTED" : body.status().trim().toUpperCase();
        String planCode = (body.planCode() == null || body.planCode().isBlank()) ? null : body.planCode().trim().toUpperCase();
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

    public record PlanItem(String code, String name, BigDecimal monthlyAmount, int suggestedVehicles) {}
    public record SubscriptionItem(String planCode, BigDecimal monthlyAmount, String status, LocalDate paidThrough, boolean overdue) {}
    public record PaymentItem(UUID id, BigDecimal amount, LocalDate paidOn, LocalDate coversThrough, String method, String note) {}
    public record CompanyGlobalItem(UUID id, String name, String country, int vehicleCount, int reservationCount,
                                    SubscriptionItem subscription, List<PaymentItem> payments) {}
    public record TicketEventItem(String status, String note, OffsetDateTime createdAt) {}
public record TicketGlobalItem(UUID id, UUID companyId, String companyName, String category, String title,
String description, String status, BigDecimal quoteAmount, String quoteNotes,
OffsetDateTime createdAt, OffsetDateTime updatedAt, List events) {}
public record CommercialRequestItem(UUID id, String companyName, String contactName, String phone, String email,
String planCode, String status, BigDecimal amountReceived, LocalDate paidOn,
LocalDate paidThrough, String note, OffsetDateTime createdAt, OffsetDateTime updatedAt) {}
public record CommercialRequestUpdate(String planCode, String status, BigDecimal amountReceived,
LocalDate paidOn, LocalDate paidThrough, String note) {}
}
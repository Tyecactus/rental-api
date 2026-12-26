package com.rental.api.platform;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.exception.ResourceConflictException;
import com.rental.api.subscription.SubscriptionRequest;
import com.rental.api.subscription.SubscriptionStatus;
import com.rental.api.payment.PaymentMethod;

@Service
public class PlatformFinanceService {
    private final JdbcTemplate jdbc;

    public PlatformFinanceService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Payment(UUID id, UUID companyId, String companyName, BigDecimal amount, LocalDate paidOn,
            LocalDate coversThrough, PaymentMethod method, String note, OffsetDateTime createdAt) {}
    public record MethodTotal(PaymentMethod method, long count, BigDecimal amount) {}
    public record Ledger(List<Payment> payments, List<MethodTotal> byMethod, long paymentCount,
            BigDecimal totalAmount, LocalDate from, LocalDate until, int page, int size) {}

    public Ledger ledger(LocalDate from, LocalDate until, UUID companyId, PaymentMethod method, int page, int size) {
        LocalDate today = LocalDate.now(ZoneId.of("America/Santo_Domingo"));
        if (from == null) from = today.withDayOfMonth(1);
        if (until == null) until = today.withDayOfMonth(today.lengthOfMonth());
        if (until.isBefore(from) || ChronoUnit.DAYS.between(from, until) > 365
                || page < 0 || page > 100000 || size < 1 || size > 100) {
            throw new InvalidRequestException("Revisa las fechas y la paginación");
        }
        String where = " where p.paid_on >= ? and p.paid_on <= ?";
        List<Object> args = new ArrayList<>();
        args.add(from);
        args.add(until);
        if (companyId != null) {
            where += " and p.company_id = ?";
            args.add(companyId);
        }
        if (method != null) {
            where += " and p.method = ?";
            args.add(method.name());
        }
        String source = " from subscription_payments p join companies c on c.id=p.company_id";
        var totals = jdbc.queryForMap("select count(*) as count, coalesce(sum(p.amount),0) as amount" + source + where,
                args.toArray());
        var byMethod = jdbc.query("select p.method, count(*) as count, sum(p.amount) as amount" + source + where
                        + " group by p.method order by sum(p.amount) desc",
                (rs, row) -> new MethodTotal(PaymentMethod.valueOf(rs.getString("method")),
                        rs.getLong("count"), rs.getBigDecimal("amount")), args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(size);
        pageArgs.add((long) page * size);
        var payments = jdbc.query(selectPayment() + source + where
                        + " order by p.paid_on desc, p.created_at desc, p.id limit ? offset ?",
                (rs, row) -> mapPayment(rs), pageArgs.toArray());
        return new Ledger(payments, byMethod, ((Number) totals.get("count")).longValue(),
                (BigDecimal) totals.get("amount"), from, until, page, size);
    }

    public SubscriptionRequest preparePlan(UUID companyId, String planCode) {
        Long companies = jdbc.queryForObject("select count(*) from companies where id=?", Long.class, companyId);
        if (companies == null || companies == 0) throw new ResourceNotFoundException("Rentadora no encontrada");
        var statuses = jdbc.query("select status from company_subscriptions where company_id=?",
                (rs, row) -> rs.getString("status"), companyId);
        if (!statuses.isEmpty() && List.of("ACTIVE", "TRIAL").contains(statuses.getFirst())) {
            throw new ResourceConflictException("La rentadora ya tiene una suscripción disponible");
        }
        var amounts = jdbc.query("select monthly_amount from platform_plans where code=?",
                (rs, row) -> rs.getBigDecimal("monthly_amount"), planCode);
        if (amounts.isEmpty()) throw new InvalidRequestException("Plan no encontrado");
        return new SubscriptionRequest(planCode, amounts.getFirst(), SubscriptionStatus.TRIAL,
                LocalDate.now(ZoneId.of("America/Santo_Domingo")));
    }

    public Payment get(UUID id) {
        var rows = jdbc.query(selectPayment() + " from subscription_payments p join companies c on c.id=p.company_id where p.id=?",
                (rs, row) -> mapPayment(rs), id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Pago no encontrado");
        return rows.getFirst();
    }

    private String selectPayment() {
        return "select p.id, p.company_id, c.name as company_name, p.amount, p.paid_on, p.covers_through, p.method, p.note, p.created_at";
    }

    private Payment mapPayment(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Payment(rs.getObject("id", UUID.class), rs.getObject("company_id", UUID.class),
                rs.getString("company_name"), rs.getBigDecimal("amount"), rs.getObject("paid_on", LocalDate.class),
                rs.getObject("covers_through", LocalDate.class), PaymentMethod.valueOf(rs.getString("method")),
                rs.getString("note"), rs.getObject("created_at", OffsetDateTime.class));
    }
}

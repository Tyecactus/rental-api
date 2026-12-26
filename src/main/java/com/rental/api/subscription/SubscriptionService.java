package com.rental.api.subscription;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Objects;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.payment.PaymentMethod;

@Service
public class SubscriptionService {
    private final JdbcTemplate jdbc;

    public SubscriptionService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public SubscriptionOverview overview(UUID companyId) {
        var plans = jdbc.query("select code, name, monthly_amount, suggested_vehicles from platform_plans order by monthly_amount",
                (rs, row) -> new SubscriptionOverview.Plan(rs.getString("code"), rs.getString("name"),
                        rs.getBigDecimal("monthly_amount"), rs.getInt("suggested_vehicles")));
        var subscriptions = jdbc.query("select plan_code, monthly_amount, status, paid_through from company_subscriptions where company_id=?",
                (rs, row) -> {
                    LocalDate through = rs.getDate("paid_through").toLocalDate();
                    var status = SubscriptionStatus.valueOf(rs.getString("status"));
                    boolean overdue = (status == SubscriptionStatus.ACTIVE || status == SubscriptionStatus.TRIAL)
                            && through.isBefore(LocalDate.now());
                    return new SubscriptionOverview.Subscription(rs.getString("plan_code"), rs.getBigDecimal("monthly_amount"),
                            status, through, overdue);
                }, companyId);
        var payments = jdbc.query("select id, amount, paid_on, covers_through, method, note from subscription_payments "
                        + "where company_id=? order by paid_on desc, created_at desc",
                (rs, row) -> new SubscriptionOverview.Payment(rs.getObject("id", UUID.class), rs.getBigDecimal("amount"),
                        rs.getDate("paid_on").toLocalDate(), rs.getDate("covers_through").toLocalDate(),
                        PaymentMethod.valueOf(rs.getString("method")), rs.getString("note")), companyId);
        Long vehicles = jdbc.queryForObject("select count(*) from vehicles where company_id=? and operational_status='ACTIVE'",
                Long.class, companyId);
        Long reservations = jdbc.queryForObject("select count(*) from reservations where company_id=?", Long.class, companyId);
        return new SubscriptionOverview(companyId, vehicles, reservations, plans,
                subscriptions.isEmpty() ? null : subscriptions.getFirst(), payments);
    }

    @Transactional
    public SubscriptionOverview save(UUID companyId, SubscriptionRequest request) {
        Integer planCount = jdbc.queryForObject("select count(*) from platform_plans where code=?", Integer.class, request.planCode());
        if (planCount == null || planCount == 0) throw new InvalidRequestException("Plan no encontrado");
        jdbc.update("""
                insert into company_subscriptions (company_id, plan_code, monthly_amount, status, paid_through)
                values (?,?,?,?,?) on conflict (company_id) do update set
                    plan_code=excluded.plan_code, monthly_amount=excluded.monthly_amount,
                    status=excluded.status, paid_through=excluded.paid_through, updated_at=current_timestamp
                """, companyId, request.planCode(), request.monthlyAmount(), request.status().name(),
                Date.valueOf(request.paidThrough()));
        return overview(companyId);
    }

    @Transactional
    public SubscriptionOverview recordPayment(UUID companyId, SubscriptionPaymentRequest request) {
        return recordPaymentInternal(companyId, UUID.randomUUID(), request);
    }

    @Transactional
    public SubscriptionOverview recordPayment(UUID companyId, UUID paymentId, SubscriptionPaymentRequest request) {
        return recordPaymentInternal(companyId, paymentId, request);
    }

    private SubscriptionOverview recordPaymentInternal(UUID companyId, UUID paymentId, SubscriptionPaymentRequest request) {
        var statuses = jdbc.query("select status from company_subscriptions where company_id=? for update",
                (rs, row) -> SubscriptionStatus.valueOf(rs.getString("status")), companyId);
        if (statuses.isEmpty()) throw new ResourceNotFoundException("Primero configura la suscripción");
        String note = request.note() == null || request.note().isBlank() ? null : request.note().trim();
        var existing = jdbc.query("""
                select company_id, amount, paid_on, covers_through, method, note
                from subscription_payments where id=?
                """, (rs, row) -> new ExistingPayment(rs.getObject("company_id", UUID.class),
                rs.getBigDecimal("amount"), rs.getObject("paid_on", LocalDate.class),
                rs.getObject("covers_through", LocalDate.class), rs.getString("method"), rs.getString("note")), paymentId);
        if (!existing.isEmpty()) {
            var payment = existing.getFirst();
            if (!payment.companyId().equals(companyId) || payment.amount().compareTo(request.amount()) != 0
                    || !payment.paidOn().equals(request.paidOn()) || !payment.coversThrough().equals(request.coversThrough())
                    || !payment.method().equals(request.method().name()) || !Objects.equals(payment.note(), note)) {
                throw new ResourceConflictException("La referencia de pago ya corresponde a otro registro");
            }
            return overview(companyId);
        }
        if (statuses.getFirst() == SubscriptionStatus.CANCELLED || statuses.getFirst() == SubscriptionStatus.PAUSED) {
            throw new ResourceConflictException("Reactiva la suscripción antes de registrar un pago");
        }
        if (request.paidOn().isAfter(LocalDate.now(ZoneId.of("America/Santo_Domingo"))) || request.coversThrough().isBefore(request.paidOn())) {
            throw new InvalidRequestException("Revisa las fechas del pago y del periodo cubierto");
        }
        jdbc.update("insert into subscription_payments (id, company_id, amount, paid_on, covers_through, method, note) "
                        + "values (?,?,?,?,?,?,?)", paymentId, companyId, request.amount(),
                Date.valueOf(request.paidOn()), Date.valueOf(request.coversThrough()), request.method().name(), note);
        jdbc.update("update company_subscriptions set status='ACTIVE', paid_through=greatest(paid_through, ?), "
                + "updated_at=current_timestamp where company_id=?", Date.valueOf(request.coversThrough()), companyId);
        return overview(companyId);
    }

    private record ExistingPayment(UUID companyId, BigDecimal amount, LocalDate paidOn, LocalDate coversThrough,
            String method, String note) {}
}

package com.rental.api.payment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class PaymentService {
    private final JdbcTemplate jdbc;

    public PaymentService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public PaymentSummary summary(UUID companyId, UUID reservationId) {
        var reservations = jdbc.query("select total_amount, currency, payment_plan, status from reservations where company_id=? and id=?",
                (rs, row) -> new RentalTotal(rs.getBigDecimal("total_amount"), rs.getString("currency").trim(),
                        rs.getString("payment_plan") == null ? null : PaymentPlan.valueOf(rs.getString("payment_plan")),
                        rs.getString("status")),
                companyId, reservationId);
        if (reservations.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        var entries = jdbc.query("select id, entry_type, method, amount, note, created_at from rental_payments "
                        + "where company_id=? and reservation_id=? order by created_at, id",
                (rs, row) -> new PaymentSummary.Entry(rs.getObject("id", UUID.class),
                        PaymentType.valueOf(rs.getString("entry_type")), PaymentMethod.valueOf(rs.getString("method")),
                        rs.getBigDecimal("amount"), rs.getString("note"), rs.getObject("created_at", OffsetDateTime.class)),
                companyId, reservationId);
        BigDecimal paid = BigDecimal.ZERO, deposit = BigDecimal.ZERO;
        for (var entry : entries) {
            switch (entry.type()) {
                case PAYMENT, BOOKING_DEPOSIT -> paid = paid.add(entry.amount());
                case PAYMENT_REFUND -> paid = paid.subtract(entry.amount());
                case DEPOSIT -> deposit = deposit.add(entry.amount());
                case DEPOSIT_REFUND -> deposit = deposit.subtract(entry.amount());
            }
        }
        var rental = reservations.getFirst();
        boolean canChoosePlan = rental.status().equals("CONFIRMED") && entries.stream().noneMatch(entry ->
                entry.type() == PaymentType.PAYMENT || entry.type() == PaymentType.BOOKING_DEPOSIT
                        || entry.type() == PaymentType.PAYMENT_REFUND);
        BigDecimal balance = rental.status().equals("CANCELLED") ? BigDecimal.ZERO : rental.amount().subtract(paid);
        return new PaymentSummary(rental.amount(), rental.currency(), paid, balance,
                deposit, rental.plan(), canChoosePlan, entries);
    }

    @Transactional
    public PaymentSummary record(UUID companyId, UUID reservationId, PaymentRequest request) {
        String status = lockReservation(companyId, reservationId);
        if (status.equals("CANCELLED")) {
            throw new ResourceConflictException("Cannot record payments for a cancelled reservation");
        }
        var current = summary(companyId, reservationId);
        switch (request.type()) {
            case PAYMENT -> requireAtMost(request.amount(), current.balance(), "Payment exceeds the outstanding balance");
            case BOOKING_DEPOSIT -> throw new InvalidRequestException("Selecciona Reserva con depósito para registrar el abono");
            case PAYMENT_REFUND -> requireAtMost(request.amount(), current.paidAmount(), "Refund exceeds the amount paid");
            case DEPOSIT -> { }
            case DEPOSIT_REFUND -> requireAtMost(request.amount(), current.depositHeld(), "Refund exceeds the deposit held");
        }
        insert(companyId, reservationId, request.type(), request.method(), request.amount(), request.note());
        return summary(companyId, reservationId);
    }

    @Transactional
    public PaymentSummary choosePlan(UUID companyId, UUID reservationId, PaymentPlanRequest request) {
        if (!lockReservation(companyId, reservationId).equals("CONFIRMED")) {
            throw new ResourceConflictException("La modalidad solo se puede elegir para una reserva confirmada");
        }
        var current = summary(companyId, reservationId);
        if (!current.canChoosePlan()) {
            throw new ResourceConflictException("Ya hay movimientos de pago registrados para esta renta");
        }
        if (request.plan() == PaymentPlan.WITH_DEPOSIT) {
            if (request.depositAmount() == null || request.method() == null
                    || request.depositAmount().compareTo(current.balance()) >= 0) {
                throw new InvalidRequestException("Indica un abono menor al total y un método de pago");
            }
            insert(companyId, reservationId, PaymentType.BOOKING_DEPOSIT, request.method(), request.depositAmount(), null);
        } else if (request.plan() == PaymentPlan.PAY_IN_FULL) {
            if (request.method() == null) throw new InvalidRequestException("Selecciona un método de pago");
            insert(companyId, reservationId, PaymentType.PAYMENT, request.method(), current.balance(), null);
        }
        jdbc.update("update reservations set payment_plan=? where company_id=? and id=?",
                request.plan().name(), companyId, reservationId);
        return summary(companyId, reservationId);
    }

    private String lockReservation(UUID companyId, UUID reservationId) {
        var statuses = jdbc.query("select status from reservations where company_id=? and id=? for update",
                (rs, row) -> rs.getString("status"), companyId, reservationId);
        if (statuses.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        return statuses.getFirst();
    }

    private void insert(UUID companyId, UUID reservationId, PaymentType type, PaymentMethod method,
            BigDecimal amount, String rawNote) {
        String note = rawNote == null || rawNote.isBlank() ? null : rawNote.trim();
        jdbc.update("insert into rental_payments (id, company_id, reservation_id, entry_type, method, amount, note) "
                        + "values (?,?,?,?,?,?,?)", UUID.randomUUID(), companyId, reservationId,
                type.name(), method.name(), amount, note);
    }

    private void requireAtMost(BigDecimal amount, BigDecimal limit, String message) {
        if (amount.compareTo(limit) > 0) throw new ResourceConflictException(message);
    }

    private record RentalTotal(BigDecimal amount, String currency, PaymentPlan plan, String status) {}
}

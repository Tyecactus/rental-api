package com.rental.api.payment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class PaymentService {
    private final JdbcTemplate jdbc;

    public PaymentService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public PaymentSummary summary(UUID companyId, UUID reservationId) {
        var reservations = jdbc.query("select total_amount, currency from reservations where company_id=? and id=?",
                (rs, row) -> new RentalTotal(rs.getBigDecimal("total_amount"), rs.getString("currency").trim()),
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
                case PAYMENT -> paid = paid.add(entry.amount());
                case PAYMENT_REFUND -> paid = paid.subtract(entry.amount());
                case DEPOSIT -> deposit = deposit.add(entry.amount());
                case DEPOSIT_REFUND -> deposit = deposit.subtract(entry.amount());
            }
        }
        var rental = reservations.getFirst();
        return new PaymentSummary(rental.amount(), rental.currency(), paid, rental.amount().subtract(paid), deposit, entries);
    }

    @Transactional
    public PaymentSummary record(UUID companyId, UUID reservationId, PaymentRequest request) {
        var statuses = jdbc.query("select status from reservations where company_id=? and id=? for update",
                (rs, row) -> rs.getString("status"), companyId, reservationId);
        if (statuses.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        if (statuses.getFirst().equals("CANCELLED")) {
            throw new ResourceConflictException("Cannot record payments for a cancelled reservation");
        }
        var current = summary(companyId, reservationId);
        switch (request.type()) {
            case PAYMENT -> requireAtMost(request.amount(), current.balance(), "Payment exceeds the outstanding balance");
            case PAYMENT_REFUND -> requireAtMost(request.amount(), current.paidAmount(), "Refund exceeds the amount paid");
            case DEPOSIT -> { }
            case DEPOSIT_REFUND -> requireAtMost(request.amount(), current.depositHeld(), "Refund exceeds the deposit held");
        }
        String note = request.note() == null || request.note().isBlank() ? null : request.note().trim();
        jdbc.update("insert into rental_payments (id, company_id, reservation_id, entry_type, method, amount, note) "
                        + "values (?,?,?,?,?,?,?)", UUID.randomUUID(), companyId, reservationId,
                request.type().name(), request.method().name(), request.amount(), note);
        return summary(companyId, reservationId);
    }

    private void requireAtMost(BigDecimal amount, BigDecimal limit, String message) {
        if (amount.compareTo(limit) > 0) throw new ResourceConflictException(message);
    }

    private record RentalTotal(BigDecimal amount, String currency) {}
}

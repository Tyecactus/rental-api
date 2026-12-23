package com.rental.api.payment;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record PaymentSummary(
        BigDecimal totalAmount, String currency, BigDecimal paidAmount, BigDecimal balance,
        BigDecimal depositHeld, PaymentPlan plan, boolean canChoosePlan, List<Entry> entries) {
    public record Entry(UUID id, PaymentType type, PaymentMethod method, BigDecimal amount,
            String note, OffsetDateTime createdAt) {}
}

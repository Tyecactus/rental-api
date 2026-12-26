package com.rental.api.commercial;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

public record CommercialRequest(UUID id, String companyName, String contactName, String phone,
        String email, String planCode, CommercialStatus status, BigDecimal amountReceived,
        LocalDate paidOn, LocalDate paidThrough, String note, OffsetDateTime createdAt,
        OffsetDateTime updatedAt) {
    public record Event(UUID id, CommercialStatus status, String note, OffsetDateTime createdAt) {}
}

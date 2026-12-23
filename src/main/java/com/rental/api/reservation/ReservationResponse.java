package com.rental.api.reservation;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.LocalDateTime;
import java.util.UUID;

public record ReservationResponse(
        UUID id,
        UUID companyId,
        UUID customerId,
        UUID vehicleId,
        OffsetDateTime startsAt,
        OffsetDateTime endsAt,
        BigDecimal dailyRate,
        int rentalDays,
        BigDecimal totalAmount,
        String currency,
        ReservationStatus status,
        String note,
        LocalDateTime createdAt,
        OffsetDateTime pickedUpAt,
        BigDecimal pickupMileage,
        Integer pickupFuelPercent,
        String pickupNotes,
        OffsetDateTime returnedAt,
        BigDecimal returnMileage,
        Integer returnFuelPercent,
        String returnNotes,
        BigDecimal paidAmount,
        BigDecimal balance) {}

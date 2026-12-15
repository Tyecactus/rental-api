package com.rental.api.reservation;

import java.time.OffsetDateTime;
import java.util.UUID;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ReservationRequest(
        @NotNull UUID customerId,
        @NotNull UUID vehicleId,
        @NotNull @Future OffsetDateTime startsAt,
        @NotNull OffsetDateTime endsAt,
        @Size(max = 1000) String note) {}

package com.rental.api.commercial;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CommercialUpdate(@NotNull CommercialStatus status, @Size(max = 30) String planCode,
        @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amountReceived,
        LocalDate paidOn, LocalDate paidThrough, @Size(max = 1000) String note) {}

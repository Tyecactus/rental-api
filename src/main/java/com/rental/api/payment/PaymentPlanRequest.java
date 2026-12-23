package com.rental.api.payment;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

public record PaymentPlanRequest(@NotNull PaymentPlan plan,
        @DecimalMin("0.01") @Digits(integer = 12, fraction = 2) BigDecimal depositAmount,
        PaymentMethod method) {}

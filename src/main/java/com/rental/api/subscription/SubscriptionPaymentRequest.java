package com.rental.api.subscription;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.rental.api.payment.PaymentMethod;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record SubscriptionPaymentRequest(@NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount,
        @NotNull LocalDate paidOn, @NotNull LocalDate coversThrough, @NotNull PaymentMethod method,
        @Size(max = 1000) String note) {}

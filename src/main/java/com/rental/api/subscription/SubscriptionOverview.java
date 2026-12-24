package com.rental.api.subscription;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.rental.api.payment.PaymentMethod;

public record SubscriptionOverview(UUID companyId, long vehicleCount, long reservationCount,
        List<Plan> plans, Subscription subscription, List<Payment> payments) {
    public record Plan(String code, String name, BigDecimal monthlyAmount, int suggestedVehicles) {}
    public record Subscription(String planCode, BigDecimal monthlyAmount, SubscriptionStatus status,
            LocalDate paidThrough, boolean overdue) {}
    public record Payment(UUID id, BigDecimal amount, LocalDate paidOn, LocalDate coversThrough,
            PaymentMethod method, String note) {}
}

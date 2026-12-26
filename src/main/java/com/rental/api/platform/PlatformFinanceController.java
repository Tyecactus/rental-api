package com.rental.api.platform;

import java.time.LocalDate;
import java.util.UUID;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.payment.PaymentMethod;
import com.rental.api.subscription.SubscriptionPaymentRequest;
import com.rental.api.subscription.SubscriptionService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/platform/finance")
public class PlatformFinanceController {
    private final PlatformFinanceService finance;
    private final SubscriptionService subscriptions;

    public PlatformFinanceController(PlatformFinanceService finance, SubscriptionService subscriptions) {
        this.finance = finance;
        this.subscriptions = subscriptions;
    }

    @GetMapping("/payments")
    public PlatformFinanceService.Ledger payments(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate until,
            @RequestParam(required = false) UUID companyId, @RequestParam(required = false) PaymentMethod method,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "25") int size) {
        return finance.ledger(from, until, companyId, method, page, size);
    }

    @PostMapping("/companies/{companyId}/payments")
    public PlatformFinanceService.Payment record(@PathVariable UUID companyId,
            @RequestHeader("Idempotency-Key") UUID paymentId, @Valid @RequestBody SubscriptionPaymentRequest request) {
        subscriptions.recordPayment(companyId, paymentId, request);
        return finance.get(paymentId);
    }
}

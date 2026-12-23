package com.rental.api.controller;

import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.payment.PaymentRequest;
import com.rental.api.payment.PaymentPlanRequest;
import com.rental.api.payment.PaymentService;
import com.rental.api.payment.PaymentSummary;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/reservations/{id}/payments")
public class PaymentController {
    private final PaymentService payments;
    private final CompanyAccessService companyAccess;
    private final AuthenticatedUser authenticatedUser;

    public PaymentController(PaymentService payments, CompanyAccessService companyAccess, AuthenticatedUser authenticatedUser) {
        this.payments = payments;
        this.companyAccess = companyAccess;
        this.authenticatedUser = authenticatedUser;
    }

    @GetMapping
    public PaymentSummary summary(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return payments.summary(companyId, id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PaymentSummary record(@PathVariable UUID id, @Valid @RequestBody PaymentRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return payments.record(companyId, id, request);
    }

    @PostMapping("/plan")
    public PaymentSummary choosePlan(@PathVariable UUID id, @Valid @RequestBody PaymentPlanRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return payments.choosePlan(companyId, id, request);
    }
}

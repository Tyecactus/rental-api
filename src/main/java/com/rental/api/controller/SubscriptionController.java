package com.rental.api.controller;

import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.subscription.SubscriptionOverview;
import com.rental.api.subscription.SubscriptionPaymentRequest;
import com.rental.api.subscription.SubscriptionRequest;
import com.rental.api.subscription.SubscriptionService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/companies/{companyId}/subscription")
public class SubscriptionController {
    private final SubscriptionService subscriptions;
    private final CompanyAccessService access;
    private final AuthenticatedUser user;

    public SubscriptionController(SubscriptionService subscriptions, CompanyAccessService access, AuthenticatedUser user) {
        this.subscriptions = subscriptions;
        this.access = access;
        this.user = user;
    }

    @GetMapping
    public SubscriptionOverview get(@PathVariable UUID companyId, Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return subscriptions.overview(companyId);
    }

    @PutMapping
    public SubscriptionOverview save(@PathVariable UUID companyId, @Valid @RequestBody SubscriptionRequest request,
            Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return subscriptions.save(companyId, request);
    }

    @PostMapping("/payments")
    public SubscriptionOverview payment(@PathVariable UUID companyId,
            @Valid @RequestBody SubscriptionPaymentRequest request, Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return subscriptions.recordPayment(companyId, request);
    }
}

package com.rental.api.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.changes.ChangeDecision;
import com.rental.api.changes.ChangeRequest;
import com.rental.api.changes.ChangeRequestInput;
import com.rental.api.changes.ChangeRequestService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/companies/{companyId}/change-requests")
public class ChangeRequestController {
    private final ChangeRequestService requests;
    private final CompanyAccessService access;
    private final AuthenticatedUser user;

    public ChangeRequestController(ChangeRequestService requests, CompanyAccessService access, AuthenticatedUser user) {
        this.requests = requests;
        this.access = access;
        this.user = user;
    }

    @GetMapping
    public List<ChangeRequest> list(@PathVariable UUID companyId, Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return requests.list(companyId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ChangeRequest create(@PathVariable UUID companyId, @Valid @RequestBody ChangeRequestInput input,
            Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return requests.create(companyId, input);
    }

    @PostMapping("/{id}/decision")
    public ChangeRequest decide(@PathVariable UUID companyId, @PathVariable UUID id,
            @Valid @RequestBody ChangeDecision decision, Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        return requests.decide(companyId, id, decision);
    }
}

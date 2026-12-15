package com.rental.api.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AddMemberRequest;
import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.auth.CompanyMembershipService;
import com.rental.api.auth.MemberResponse;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/companies/{companyId}/members")
public class CompanyMembershipController {
    private final CompanyMembershipService membershipService;
    private final CompanyAccessService accessService;
    private final AuthenticatedUser authenticatedUser;

    public CompanyMembershipController(CompanyMembershipService membershipService,
            CompanyAccessService accessService, AuthenticatedUser authenticatedUser) {
        this.membershipService = membershipService;
        this.accessService = accessService;
        this.authenticatedUser = authenticatedUser;
    }

    @GetMapping
    public List<MemberResponse> list(@PathVariable UUID companyId, Authentication authentication) {
        accessService.requireManager(authenticatedUser.id(authentication), companyId);
        return membershipService.list(companyId);
    }

    @PostMapping
    public MemberResponse add(@PathVariable UUID companyId, @Valid @RequestBody AddMemberRequest request,
            Authentication authentication) {
        String actorRole = accessService.requireManager(authenticatedUser.id(authentication), companyId);
        return membershipService.add(companyId, request, actorRole);
    }
}

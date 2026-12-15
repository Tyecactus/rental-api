package com.rental.api.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.customer.CustomerRequest;
import com.rental.api.customer.CustomerResponse;
import com.rental.api.customer.CustomerService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/customers")
public class CustomerController {
    private final CustomerService customerService;
    private final CompanyAccessService companyAccess;
    private final AuthenticatedUser authenticatedUser;

    public CustomerController(CustomerService customerService, CompanyAccessService companyAccess,
            AuthenticatedUser authenticatedUser) {
        this.customerService = customerService;
        this.companyAccess = companyAccess;
        this.authenticatedUser = authenticatedUser;
    }

    @GetMapping
    public List<CustomerResponse> getAll(Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return customerService.getAll(companyId);
    }

    @GetMapping("/{id}")
    public CustomerResponse getById(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return customerService.getById(companyId, id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CustomerResponse create(@Valid @RequestBody CustomerRequest request, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return customerService.create(companyId, request);
    }

    @PutMapping("/{id}")
    public CustomerResponse update(@PathVariable UUID id, @Valid @RequestBody CustomerRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return customerService.update(companyId, id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deactivate(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireManager(authenticatedUser.id(authentication), companyId);
        customerService.deactivate(companyId, id);
    }

    private void authorize(Authentication authentication, UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
    }
}

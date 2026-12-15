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
import com.rental.api.dto.VehicleRequest;
import com.rental.api.dto.VehicleResponse;
import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.service.VehicleService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/vehicles")
public class VehicleController {
    private final VehicleService vehicleService;
    private final AuthenticatedUser authenticatedUser;
    private final CompanyAccessService companyAccess;

    public VehicleController(VehicleService vehicleService, AuthenticatedUser authenticatedUser,
            CompanyAccessService companyAccess) {
        this.vehicleService = vehicleService;
        this.authenticatedUser = authenticatedUser;
        this.companyAccess = companyAccess;
    }

    @GetMapping
    public List<VehicleResponse> getAllVehicles(Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return vehicleService.getAllVehicles(companyId);
    }

    @GetMapping("/{id}")
    public VehicleResponse getVehicleById(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorize(authentication, companyId);
        return vehicleService.getVehicleById(id, companyId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public VehicleResponse createVehicle(@Valid @RequestBody VehicleRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        authorizeWrite(authentication, companyId);
        requireMatchingCompany(request, companyId);
        return vehicleService.createVehicle(request);
    }

    @PutMapping("/{id}")
    public VehicleResponse updateVehicle(@PathVariable UUID id, @Valid @RequestBody VehicleRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        authorizeWrite(authentication, companyId);
        requireMatchingCompany(request, companyId);
        return vehicleService.updateVehicle(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteVehicle(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        authorizeWrite(authentication, companyId);
        vehicleService.deleteVehicle(id, companyId);
    }

    private void authorize(Authentication authentication, UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
    }

    private void authorizeWrite(Authentication authentication, UUID companyId) {
        companyAccess.requireVehicleWrite(authenticatedUser.id(authentication), companyId);
    }

    private void requireMatchingCompany(VehicleRequest request, UUID companyId) {
        if (!companyId.equals(request.companyId())) {
            throw new ResourceNotFoundException("Company not found");
        }
    }
}

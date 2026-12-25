package com.rental.api.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.reservation.ReservationRequest;
import com.rental.api.reservation.HandoverRequest;
import com.rental.api.reservation.ReservationResponse;
import com.rental.api.reservation.ReservationService;
import com.rental.api.reservation.ReservationStatus;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/reservations")
public class ReservationController {
    private final ReservationService reservationService;
    private final CompanyAccessService companyAccess;
    private final AuthenticatedUser authenticatedUser;

    public ReservationController(ReservationService reservationService, CompanyAccessService companyAccess,
            AuthenticatedUser authenticatedUser) {
        this.reservationService = reservationService;
        this.companyAccess = companyAccess;
        this.authenticatedUser = authenticatedUser;
    }

    @GetMapping
    public List<ReservationResponse> getAll(Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId,
            @RequestParam(required = false) ReservationStatus status) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reservationService.getAll(companyId, status);
    }

    @GetMapping("/{id}")
    public ReservationResponse getById(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reservationService.getById(companyId, id);
    }

    @GetMapping("/archived")
    public List<ReservationResponse> archived(Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireManager(authenticatedUser.id(authentication), companyId);
        return reservationService.archived(companyId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeCompleted(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireManager(authenticatedUser.id(authentication), companyId);
        reservationService.archive(companyId, id, false);
    }

    @PostMapping("/{id}/restore")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void restore(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireManager(authenticatedUser.id(authentication), companyId);
        reservationService.archive(companyId, id, true);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ReservationResponse create(@Valid @RequestBody ReservationRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reservationService.create(companyId, request);
    }

    @PostMapping("/{id}/cancel")
    public ReservationResponse cancel(@PathVariable UUID id, Authentication authentication,
            @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireManager(authenticatedUser.id(authentication), companyId);
        return reservationService.cancel(companyId, id);
    }

    @PostMapping("/{id}/pickup")
    public ReservationResponse pickUp(@PathVariable UUID id, @Valid @RequestBody HandoverRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reservationService.pickUp(companyId, id, request);
    }

    @PostMapping("/{id}/return")
    public ReservationResponse returnVehicle(@PathVariable UUID id, @Valid @RequestBody HandoverRequest request,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reservationService.returnVehicle(companyId, id, request);
    }
}

package com.rental.api.customer;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

public record CustomerResponse(
        UUID id,
        UUID companyId,
        String fullName,
        String email,
        String phone,
        String driverLicenseNumber,
        String driverLicenseCountry,
        LocalDate driverLicenseExpiresOn,
        String status,
        LocalDateTime createdAt,
        LocalDateTime updatedAt) {}

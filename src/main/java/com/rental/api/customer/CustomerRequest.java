package com.rental.api.customer;

import java.time.LocalDate;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CustomerRequest(
        @NotBlank(message = "Customer name is required")
        @Size(max = 150, message = "Customer name cannot exceed 150 characters")
        String fullName,
        @Email(message = "Email must be valid")
        @Size(max = 255, message = "Email cannot exceed 255 characters")
        String email,
        @Size(max = 30, message = "Phone cannot exceed 30 characters")
        String phone,
        @Size(max = 60, message = "Driver license number cannot exceed 60 characters")
        String driverLicenseNumber,
        @Pattern(regexp = "^[A-Za-z]{2}$", message = "Driver license country must be a 2-letter code")
        String driverLicenseCountry,
        LocalDate driverLicenseExpiresOn) {}

package com.rental.api.commercial;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CommercialRequestInput(
        @NotBlank @Size(max = 150) String companyName,
        @NotBlank @Size(max = 150) String contactName,
        @NotBlank @Size(max = 30) String phone,
        @NotBlank @Email @Size(max = 255) String email,
        @Size(max = 30) String planCode) {}

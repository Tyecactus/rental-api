
package com.rental.api.dto;

import java.math.BigDecimal;
import java.util.UUID;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record VehicleRequest(

    @NotNull(message = "Company is required")
    UUID companyId,

    @NotBlank(message = "Brand is required")
    @Size(max = 80, message = "Brand cannot exceed 80 characters")
    String brand,

    @NotBlank(message = "Model is required")
    @Size(max = 100, message = "Model cannot exceed 100 characters")
    String model,

    @NotNull(message = "Year is required")
    @Min(value = 1886, message = "Year must be 1886 or later")
    @Max(value = 2100, message = "Year cannot exceed 2100")
    Integer year,

    @NotBlank(message = "License plate is required")
    @Size(max = 20, message = "License plate cannot exceed 20 characters")
    String licensePlate,

    @NotBlank(message = "VIN is required")
    @Pattern(
        regexp = "^[A-HJ-NPR-Z0-9]{17}$",
        message = "VIN must contain 17 valid characters"
    )
    String vin,

    @Size(max = 50, message = "Color cannot exceed 50 characters")
    String color,

    @NotNull(message = "Mileage is required")
    @DecimalMin(value = "0.0", message = "Mileage cannot be negative")
    BigDecimal mileage,

    @NotBlank(message = "Mileage unit is required")
    @Pattern(
        regexp = "^(KM|MILES)$",
        message = "Mileage unit must be KM or MILES"
    )
    String mileageUnit,

    @NotBlank(message = "Transmission is required")
    @Pattern(
        regexp = "^(AUTOMATIC|MANUAL)$",
        message = "Transmission must be AUTOMATIC or MANUAL"
    )
    String transmission,

    @NotBlank(message = "Fuel type is required")
    @Pattern(
        regexp = "^(GASOLINE|DIESEL|HYBRID|ELECTRIC|PLUG_IN_HYBRID)$",
        message = "Invalid fuel type"
    )
    String fuelType,

    @NotNull(message = "Daily rate is required")
    @DecimalMin(value = "0.0", inclusive = false,
        message = "Daily rate must be greater than zero")
    @Digits(integer = 10, fraction = 2,
        message = "Daily rate allows up to 10 integer digits and 2 decimals")
    BigDecimal dailyRate,

    @NotBlank(message = "Currency is required")
    @Pattern(
        regexp = "^[A-Z]{3}$",
        message = "Currency must be a 3-letter uppercase code"
    )
    String currency

) {}

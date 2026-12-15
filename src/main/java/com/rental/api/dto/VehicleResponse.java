
package com.rental.api.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

public record VehicleResponse(
    UUID id,
    UUID companyId,
    String brand,
    String model,
    Integer year,
    String licensePlate,
    String vin,
    String color,
    BigDecimal mileage,
    String mileageUnit,
    String transmission,
    String fuelType,
    BigDecimal dailyRate,
    String currency,
    String operationalStatus,
    LocalDateTime createdAt,
    LocalDateTime updatedAt
) {}

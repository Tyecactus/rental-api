package com.rental.api.repository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.rental.api.entity.Vehicle;

public interface VehicleRepository extends JpaRepository<Vehicle, UUID> {
    List<Vehicle> findByCompanyId(UUID companyId);

    Optional<Vehicle> findByIdAndCompanyId(UUID id, UUID companyId);
}

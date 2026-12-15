
package com.rental.api.service;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.rental.api.dto.VehicleRequest;
import com.rental.api.dto.VehicleResponse;
import com.rental.api.entity.Vehicle;
import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.repository.VehicleRepository;

@Service
public class VehicleService {

    private final VehicleRepository vehicleRepository;

    public VehicleService(VehicleRepository vehicleRepository) {
        this.vehicleRepository = vehicleRepository;
    }

    public List<VehicleResponse> getAllVehicles(UUID companyId) {
        return vehicleRepository.findByCompanyId(companyId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    public VehicleResponse getVehicleById(UUID id, UUID companyId) {
        Vehicle vehicle = vehicleRepository
                .findByIdAndCompanyId(id, companyId)
                .orElseThrow(() ->
                        new ResourceNotFoundException("Vehicle not found"));

        return toResponse(vehicle);
    }

    public VehicleResponse createVehicle(VehicleRequest request) {
        Vehicle vehicle = new Vehicle();

        vehicle.setCompanyId(request.companyId());
        vehicle.setBrand(request.brand());
        vehicle.setModel(request.model());
        vehicle.setYear(request.year());
        vehicle.setLicensePlate(request.licensePlate());
        vehicle.setVin(request.vin());
        vehicle.setColor(request.color());
        vehicle.setMileage(request.mileage());
        vehicle.setMileageUnit(request.mileageUnit());
        vehicle.setTransmission(request.transmission());
        vehicle.setFuelType(request.fuelType());
        vehicle.setDailyRate(request.dailyRate());
        vehicle.setCurrency(request.currency());
        vehicle.setOperationalStatus("ACTIVE");

        Vehicle savedVehicle = vehicleRepository.save(vehicle);

        return toResponse(savedVehicle);
    }


    public VehicleResponse updateVehicle(UUID id, VehicleRequest request) {

        Vehicle vehicle = vehicleRepository
                .findByIdAndCompanyId(id, request.companyId())
                .orElseThrow(() ->
                        new ResourceNotFoundException("Vehicle not found"));

        vehicle.setBrand(request.brand());
        vehicle.setModel(request.model());
        vehicle.setYear(request.year());
        vehicle.setLicensePlate(request.licensePlate());
        vehicle.setVin(request.vin());
        vehicle.setColor(request.color());
        vehicle.setMileage(request.mileage());
        vehicle.setMileageUnit(request.mileageUnit());
        vehicle.setTransmission(request.transmission());
        vehicle.setFuelType(request.fuelType());
        vehicle.setDailyRate(request.dailyRate());
        vehicle.setCurrency(request.currency());

        Vehicle updatedVehicle = vehicleRepository.save(vehicle);

        return toResponse(updatedVehicle);
    }


    public void deleteVehicle(UUID id, UUID companyId) {

        Vehicle vehicle = vehicleRepository
                .findByIdAndCompanyId(id, companyId)
                .orElseThrow(() ->
                        new ResourceNotFoundException("Vehicle not found"));

        vehicle.setOperationalStatus("INACTIVE");

        vehicleRepository.save(vehicle);
    }


    private VehicleResponse toResponse(Vehicle vehicle) {
        return new VehicleResponse(
                vehicle.getId(),
                vehicle.getCompanyId(),
                vehicle.getBrand(),
                vehicle.getModel(),
                vehicle.getYear(),
                vehicle.getLicensePlate(),
                vehicle.getVin(),
                vehicle.getColor(),
                vehicle.getMileage(),
                vehicle.getMileageUnit(),
                vehicle.getTransmission(),
                vehicle.getFuelType(),
                vehicle.getDailyRate(),
                vehicle.getCurrency(),
                vehicle.getOperationalStatus(),
                vehicle.getCreatedAt(),
                vehicle.getUpdatedAt()
        );
    }
}

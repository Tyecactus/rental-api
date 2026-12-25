package com.rental.api.reservation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class ReservationService {
    private static final String COLUMNS = "id, company_id, customer_id, vehicle_id, starts_at, ends_at, "
            + "daily_rate, rental_days, total_amount, currency, status, note, created_at, "
            + "picked_up_at, pickup_mileage, pickup_fuel_percent, pickup_notes, "
            + "returned_at, return_mileage, return_fuel_percent, return_notes, "
            + "coalesce((select sum(case when p.entry_type in ('PAYMENT','BOOKING_DEPOSIT') then p.amount "
            + "when p.entry_type='PAYMENT_REFUND' then -p.amount else 0 end) from rental_payments p "
            + "where p.reservation_id=reservations.id and p.company_id=reservations.company_id),0) as paid_amount";
    private final JdbcTemplate jdbc;

    public ReservationService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<ReservationResponse> getAll(UUID companyId, ReservationStatus status) {
        if (status == null) {
            return jdbc.query("select " + COLUMNS + " from reservations where company_id=? and archived_at is null order by starts_at",
                    (rs, row) -> map(rs), companyId);
        }
        return jdbc.query("select " + COLUMNS + " from reservations where company_id=? and status=? and archived_at is null order by starts_at",
                (rs, row) -> map(rs), companyId, status.name());
    }

    public List<ReservationResponse> archived(UUID companyId) {
        return jdbc.query("select " + COLUMNS + " from reservations where company_id=? "
                + "and status='COMPLETED' and archived_at is not null order by archived_at desc",
                (rs, row) -> map(rs), companyId);
    }

    @Transactional
    public void archive(UUID companyId, UUID id, boolean restore) {
        int changed = jdbc.update("update reservations set archived_at=" + (restore ? "null" : "current_timestamp")
                + " where company_id=? and id=? and status='COMPLETED' and archived_at is "
                + (restore ? "not null" : "null"), companyId, id);
        if (changed == 0) {
            getById(companyId, id);
            throw new ResourceConflictException("Solo se pueden quitar o restaurar reservas completadas en el estado correspondiente");
        }
    }

    public ReservationResponse getById(UUID companyId, UUID id) {
        var rows = jdbc.query("select " + COLUMNS + " from reservations where company_id=? and id=?",
                (rs, row) -> map(rs), companyId, id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        return rows.getFirst();
    }

    @Transactional
    public ReservationResponse create(UUID companyId, ReservationRequest request) {
        OffsetDateTime start = request.startsAt();
        OffsetDateTime end = request.endsAt();
        if (end == null || !end.isAfter(start)) {
            throw new InvalidRequestException("Reservation end time must be after its start time");
        }

        Integer customerCount = jdbc.queryForObject("select count(*) from customers "
                + "where id=? and company_id=? and status='ACTIVE'", Integer.class,
                request.customerId(), companyId);
        if (customerCount == null || customerCount == 0) {
            throw new ResourceNotFoundException("Active customer not found");
        }

        VehicleRate vehicle = lockAvailableVehicle(companyId, request.vehicleId());
        if (vehicle.dailyRate().signum() <= 0) {
            throw new InvalidRequestException("Vehicle daily rate must be greater than zero");
        }
        Integer conflicts = jdbc.queryForObject("select count(*) from reservations where vehicle_id=? "
                + "and company_id=? and status in ('CONFIRMED','IN_PROGRESS') and starts_at < ? and ends_at > ?",
                Integer.class, request.vehicleId(), companyId, end, start);
        if (conflicts != null && conflicts > 0) {
            throw new ResourceConflictException("Vehicle is already reserved during part of this period");
        }

        long seconds = Duration.between(start.toInstant(), end.toInstant()).getSeconds();
        int rentalDays = Math.toIntExact(Math.max(1, (seconds + 86_399) / 86_400));
        BigDecimal total = vehicle.dailyRate().multiply(BigDecimal.valueOf(rentalDays))
                .setScale(2, RoundingMode.HALF_UP);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into reservations (id, company_id, customer_id, vehicle_id, starts_at, ends_at, "
                        + "daily_rate, rental_days, total_amount, currency, status, note) "
                        + "values (?,?,?,?,?,?,?,?,?,?, 'CONFIRMED',?)",
                id, companyId, request.customerId(), request.vehicleId(), start, end,
                vehicle.dailyRate(), rentalDays, total, vehicle.currency(), normalize(request.note()));
        return getById(companyId, id);
    }

    @Transactional
    public ReservationResponse cancel(UUID companyId, UUID id) {
        var locked = jdbc.query("select id from reservations where company_id=? and id=? for update",
                (rs, row) -> rs.getObject("id", UUID.class), companyId, id);
        if (locked.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        ReservationResponse reservation = getById(companyId, id);
        if (reservation.status() == ReservationStatus.CANCELLED) return reservation;
        if (reservation.status() != ReservationStatus.CONFIRMED) {
            throw new ResourceConflictException("Reservation cannot be cancelled in its current status");
        }
        BigDecimal retained = jdbc.queryForObject("select coalesce(sum(case when entry_type in ('PAYMENT','BOOKING_DEPOSIT','DEPOSIT') "
                + "then amount else -amount end),0) from rental_payments where company_id=? and reservation_id=?",
                BigDecimal.class, companyId, id);
        if (retained != null && retained.signum() > 0) {
            throw new ResourceConflictException("Refund payments and deposits before cancelling the reservation");
        }
        jdbc.update("update reservations set status='CANCELLED' where company_id=? and id=?", companyId, id);
        return getById(companyId, id);
    }

    @Transactional
    public ReservationResponse pickUp(UUID companyId, UUID id, HandoverRequest request) {
        ReservationResponse reservation = lockRental(companyId, id);
        if (reservation.status() != ReservationStatus.CONFIRMED) {
            throw new ResourceConflictException("Only confirmed reservations can be picked up");
        }
        if (!OffsetDateTime.now().isBefore(reservation.endsAt())) {
            throw new ResourceConflictException("The reservation period has ended");
        }
        Integer openRentals = jdbc.queryForObject("select count(*) from reservations where vehicle_id=? "
                + "and status='IN_PROGRESS'", Integer.class, reservation.vehicleId());
        if (openRentals != null && openRentals > 0) {
            throw new ResourceConflictException("The vehicle is still on another rental");
        }
        BigDecimal currentMileage = vehicleMileage(companyId, reservation.vehicleId(), true);
        if (request.mileage().compareTo(currentMileage) < 0) {
            throw new InvalidRequestException("Pickup mileage cannot be lower than the vehicle mileage");
        }
        jdbc.update("update reservations set status='IN_PROGRESS', picked_up_at=current_timestamp, "
                        + "pickup_mileage=?, pickup_fuel_percent=?, pickup_notes=? where company_id=? and id=?",
                request.mileage(), request.fuelPercent(), normalize(request.notes()), companyId, id);
        updateMileage(companyId, reservation.vehicleId(), request.mileage());
        return getById(companyId, id);
    }

    @Transactional
    public ReservationResponse returnVehicle(UUID companyId, UUID id, HandoverRequest request) {
        ReservationResponse reservation = lockRental(companyId, id);
        if (reservation.status() != ReservationStatus.IN_PROGRESS) {
            throw new ResourceConflictException("Only rentals in progress can be returned");
        }
        BigDecimal currentMileage = vehicleMileage(companyId, reservation.vehicleId(), false);
        if (request.mileage().compareTo(reservation.pickupMileage()) < 0
                || request.mileage().compareTo(currentMileage) < 0) {
            throw new InvalidRequestException("Return mileage cannot be lower than the recorded mileage");
        }
        jdbc.update("update reservations set status='COMPLETED', returned_at=current_timestamp, "
                        + "return_mileage=?, return_fuel_percent=?, return_notes=? where company_id=? and id=?",
                request.mileage(), request.fuelPercent(), normalize(request.notes()), companyId, id);
        updateMileage(companyId, reservation.vehicleId(), request.mileage());
        return getById(companyId, id);
    }

    private ReservationResponse lockRental(UUID companyId, UUID id) {
        ReservationResponse reservation = getById(companyId, id);
        // Match the vehicle lock used when creating reservations.
        jdbc.queryForObject("select id from vehicles where company_id=? and id=? for update",
                UUID.class, companyId, reservation.vehicleId());
        jdbc.queryForObject("select id from reservations where company_id=? and id=? for update",
                UUID.class, companyId, id);
        return getById(companyId, id);
    }

    private BigDecimal vehicleMileage(UUID companyId, UUID vehicleId, boolean requireActive) {
        var rows = jdbc.query("select mileage from vehicles where company_id=? and id=?"
                        + (requireActive ? " and operational_status='ACTIVE'" : ""),
                (rs, row) -> rs.getBigDecimal("mileage"), companyId, vehicleId);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Vehicle not found");
        return rows.getFirst();
    }

    private void updateMileage(UUID companyId, UUID vehicleId, BigDecimal mileage) {
        jdbc.update("update vehicles set mileage=?, updated_at=current_timestamp where company_id=? and id=?",
                mileage, companyId, vehicleId);
    }

    private VehicleRate lockAvailableVehicle(UUID companyId, UUID vehicleId) {
        try {
            return jdbc.queryForObject("select daily_rate,currency from vehicles where id=? and company_id=? "
                            + "and operational_status='ACTIVE' for update",
                    (rs, row) -> new VehicleRate(rs.getBigDecimal("daily_rate"), rs.getString("currency")),
                    vehicleId, companyId);
        } catch (EmptyResultDataAccessException e) {
            throw new ResourceNotFoundException("Active vehicle not found");
        }
    }

    private static ReservationResponse map(ResultSet rs) throws SQLException {
        var created = rs.getTimestamp("created_at");
        var paid = rs.getBigDecimal("paid_amount");
        var status = ReservationStatus.valueOf(rs.getString("status"));
        var balance = status == ReservationStatus.CANCELLED ? BigDecimal.ZERO : rs.getBigDecimal("total_amount").subtract(paid);
        return new ReservationResponse(
                rs.getObject("id", UUID.class),
                rs.getObject("company_id", UUID.class),
                rs.getObject("customer_id", UUID.class),
                rs.getObject("vehicle_id", UUID.class),
                rs.getObject("starts_at", OffsetDateTime.class),
                rs.getObject("ends_at", OffsetDateTime.class),
                rs.getBigDecimal("daily_rate"),
                rs.getInt("rental_days"),
                rs.getBigDecimal("total_amount"),
                rs.getString("currency").trim(),
                status,
                rs.getString("note"),
                created.toLocalDateTime(),
                rs.getObject("picked_up_at", OffsetDateTime.class),
                rs.getBigDecimal("pickup_mileage"),
                rs.getObject("pickup_fuel_percent", Integer.class),
                rs.getString("pickup_notes"),
                rs.getObject("returned_at", OffsetDateTime.class),
                rs.getBigDecimal("return_mileage"),
                rs.getObject("return_fuel_percent", Integer.class),
                rs.getString("return_notes"), paid, balance);
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private record VehicleRate(BigDecimal dailyRate, String currency) {}
}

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
            + "daily_rate, rental_days, total_amount, currency, status, note, created_at";
    private final JdbcTemplate jdbc;

    public ReservationService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<ReservationResponse> getAll(UUID companyId, ReservationStatus status) {
        if (status == null) {
            return jdbc.query("select " + COLUMNS + " from reservations where company_id=? order by starts_at",
                    (rs, row) -> map(rs), companyId);
        }
        return jdbc.query("select " + COLUMNS + " from reservations where company_id=? and status=? order by starts_at",
                (rs, row) -> map(rs), companyId, status.name());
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
                + "and company_id=? and status='CONFIRMED' and starts_at < ? and ends_at > ?",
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
        int updated = jdbc.update("update reservations set status='CANCELLED' "
                + "where company_id=? and id=? and status='CONFIRMED'", companyId, id);
        ReservationResponse reservation = getById(companyId, id);
        if (updated == 0 && reservation.status() != ReservationStatus.CANCELLED) {
            throw new ResourceConflictException("Reservation cannot be cancelled in its current status");
        }
        return reservation;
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
                ReservationStatus.valueOf(rs.getString("status")),
                rs.getString("note"),
                created.toLocalDateTime());
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private record VehicleRate(BigDecimal dailyRate, String currency) {}
}

package com.rental.api.customer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.ResourceNotFoundException;

@Service
public class CustomerService {
    private static final String SELECT_COLUMNS = "id, company_id, full_name, email, phone, "
            + "driver_license_number, driver_license_country, driver_license_expires_on, "
            + "status, created_at, updated_at";
    private final JdbcTemplate jdbc;

    public CustomerService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<CustomerResponse> getAll(UUID companyId) {
        return jdbc.query("select " + SELECT_COLUMNS + " from customers where company_id=? order by full_name, created_at",
                (rs, row) -> map(rs), companyId);
    }

    public CustomerResponse getById(UUID companyId, UUID customerId) {
        var rows = jdbc.query("select " + SELECT_COLUMNS + " from customers where company_id=? and id=?",
                (rs, row) -> map(rs), companyId, customerId);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Customer not found");
        return rows.getFirst();
    }

    @Transactional
    public CustomerResponse create(UUID companyId, CustomerRequest request) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into customers (id, company_id, full_name, email, phone, driver_license_number, "
                        + "driver_license_country, driver_license_expires_on) values (?,?,?,?,?,?,?,?)",
                id, companyId, request.fullName().trim(), normalizeEmail(request.email()), normalize(request.phone()),
                normalize(request.driverLicenseNumber()), normalizeCountry(request.driverLicenseCountry()),
                request.driverLicenseExpiresOn());
        return getById(companyId, id);
    }

    @Transactional
    public CustomerResponse update(UUID companyId, UUID customerId, CustomerRequest request) {
        int updated = jdbc.update("update customers set full_name=?, email=?, phone=?, driver_license_number=?, "
                        + "driver_license_country=?, driver_license_expires_on=?, updated_at=CURRENT_TIMESTAMP "
                        + "where company_id=? and id=? and status='ACTIVE'",
                request.fullName().trim(), normalizeEmail(request.email()), normalize(request.phone()),
                normalize(request.driverLicenseNumber()), normalizeCountry(request.driverLicenseCountry()),
                request.driverLicenseExpiresOn(), companyId, customerId);
        if (updated == 0) throw new ResourceNotFoundException("Active customer not found");
        return getById(companyId, customerId);
    }

    @Transactional
    public void deactivate(UUID companyId, UUID customerId) {
        int updated = jdbc.update("update customers set status='INACTIVE', updated_at=CURRENT_TIMESTAMP "
                + "where company_id=? and id=? and status='ACTIVE'", companyId, customerId);
        if (updated == 0) throw new ResourceNotFoundException("Active customer not found");
    }

    private static CustomerResponse map(ResultSet rs) throws SQLException {
        var expiresOn = rs.getDate("driver_license_expires_on");
        var createdAt = rs.getTimestamp("created_at");
        var updatedAt = rs.getTimestamp("updated_at");
        return new CustomerResponse(
                rs.getObject("id", UUID.class),
                rs.getObject("company_id", UUID.class),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("phone"),
                rs.getString("driver_license_number"),
                rs.getString("driver_license_country"),
                expiresOn == null ? null : expiresOn.toLocalDate(),
                rs.getString("status"),
                createdAt.toLocalDateTime(),
                updatedAt.toLocalDateTime());
    }

    private static String normalizeEmail(String value) {
        return value == null || value.isBlank() ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeCountry(String value) {
        return value == null || value.isBlank() ? null : value.trim().toUpperCase(Locale.ROOT);
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

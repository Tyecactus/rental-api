package com.rental.api.auth;

import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import com.rental.api.exception.ResourceNotFoundException;
import com.rental.api.exception.ForbiddenOperationException;

@Service
public class CompanyAccessService {
    private final JdbcTemplate jdbc;
    public CompanyAccessService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public void requireMembership(UUID userId, UUID companyId) {
        role(userId, companyId);
    }

    public String requireManager(UUID userId, UUID companyId) {
        String role = role(userId, companyId);
        if (!role.equals("OWNER") && !role.equals("ADMIN")) {
            throw new ForbiddenOperationException("Only company owners and admins can manage company access");
        }
        return role;
    }

    public void requireVehicleWrite(UUID userId, UUID companyId) {
        String role = role(userId, companyId);
        if (role.equals("EMPLOYEE")) {
            throw new ForbiddenOperationException("Employees have read-only access to vehicles");
        }
    }

    private String role(UUID userId, UUID companyId) {
        var roles = jdbc.query("select role from company_memberships where user_id=? and company_id=? and status='ACTIVE'",
                (rs, row) -> rs.getString("role"), userId, companyId);
        if (roles.isEmpty()) throw new ResourceNotFoundException("Company not found");
        return roles.getFirst();
    }
}

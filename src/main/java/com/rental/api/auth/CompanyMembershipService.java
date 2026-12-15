package com.rental.api.auth;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class CompanyMembershipService {
    private final JdbcTemplate jdbc;

    public CompanyMembershipService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<MemberResponse> list(UUID companyId) {
        return jdbc.query("select u.id,u.email,u.full_name,cm.role,cm.status from company_memberships cm join users u on u.id=cm.user_id where cm.company_id=? order by u.full_name",
                (rs, row) -> new MemberResponse(rs.getObject("id", UUID.class), rs.getString("email"),
                        rs.getString("full_name"), rs.getString("role"), rs.getString("status")), companyId);
    }

    @Transactional
    public MemberResponse add(UUID companyId, AddMemberRequest request, String actorRole) {
        if (actorRole.equals("ADMIN") && request.role() != MembershipRole.EMPLOYEE) {
            throw new com.rental.api.exception.ForbiddenOperationException("Admins can add employees only");
        }
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        var users = jdbc.query("select id,email,full_name from users where lower(email)=?",
                (rs, row) -> new MemberResponse(rs.getObject("id", UUID.class), rs.getString("email"),
                        rs.getString("full_name"), request.role().name(), "ACTIVE"), email);
        if (users.isEmpty()) throw new ResourceNotFoundException("Registered user not found");
        MemberResponse user = users.getFirst();
        List<String> current = jdbc.query("select status from company_memberships where company_id=? and user_id=?",
                (rs, row) -> rs.getString("status"), companyId, user.userId());
        if (!current.isEmpty() && current.getFirst().equals("ACTIVE")) {
            throw new ResourceConflictException("User is already an active member of this company");
        }
        if (current.isEmpty()) {
            jdbc.update("insert into company_memberships (company_id,user_id,role,status) values (?,?,?,'ACTIVE')",
                    companyId, user.userId(), request.role().name());
        } else {
            jdbc.update("update company_memberships set role=?,status='ACTIVE' where company_id=? and user_id=?",
                    request.role().name(), companyId, user.userId());
        }
        return user;
    }
}

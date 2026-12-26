package com.rental.api.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import javax.crypto.SecretKey;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.InvalidCredentialsException;
import com.rental.api.exception.ResourceConflictException;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

@Service
public class AuthService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final SecretKey signingKey;
    private final long expirationSeconds;
    private final String bootstrapSecret;

    public AuthService(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.expiration-seconds:3600}") long expirationSeconds,
            @Value("${app.auth.bootstrap-secret:}") String bootstrapSecret) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        this.expirationSeconds = expirationSeconds;
        this.bootstrapSecret = bootstrapSecret;
    }

    @Transactional
    public TokenResponse register(RegisterRequest request) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (jdbc.queryForObject("select count(*) from users where lower(email)=?", Integer.class, email) > 0) {
            throw new ResourceConflictException("An account with this email already exists");
        }
        UUID userId = UUID.randomUUID();
        UUID companyId = UUID.randomUUID();
        try {
            jdbc.update("insert into users (id,email,password_hash,full_name,is_platform_admin) values (?,?,?,?,false)",
                    userId, email, passwordEncoder.encode(request.password()), request.fullName().trim());
            jdbc.update("insert into companies (id,name,country) values (?,?,?)",
                    companyId, request.companyName().trim(), request.country().toUpperCase(Locale.ROOT));
            jdbc.update("insert into company_memberships (company_id,user_id,role,status) values (?,?,?,?)",
                    companyId, userId, "OWNER", "ACTIVE");
        } catch (DuplicateKeyException e) {
            throw new ResourceConflictException("An account with this email already exists");
        }
        return issue(userId, companyId, false);
    }

    public TokenResponse login(AuthRequest request) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        var rows = jdbc.query("select id,password_hash,is_platform_admin from users where lower(email)=?", (rs, row) ->
                new UserCredential(
                        rs.getObject("id", UUID.class),
                        rs.getString("password_hash"),
                        rs.getBoolean("is_platform_admin")), email);
        if (rows.isEmpty() || !passwordEncoder.matches(request.password(), rows.getFirst().passwordHash())) {
            throw new InvalidCredentialsException();
        }
        UUID userId = rows.getFirst().id();
        boolean isPlatformAdmin = rows.getFirst().isPlatformAdmin();
        var memberships = jdbc.query("select company_id from company_memberships where user_id=? and status='ACTIVE' order by created_at limit 1",
                (rs, row) -> rs.getObject("company_id", UUID.class), userId);
        UUID companyId = memberships.isEmpty() ? null : memberships.getFirst();
        return issue(userId, companyId, isPlatformAdmin);
    }

    @Transactional
    public TokenResponse bootstrapLegacyOwner(String email, String password, String suppliedSecret) {
        if (bootstrapSecret.isBlank() || suppliedSecret == null ||
                !MessageDigest.isEqual(bootstrapSecret.getBytes(StandardCharsets.UTF_8),
                        suppliedSecret.getBytes(StandardCharsets.UTF_8))) {
            throw new InvalidCredentialsException();
        }
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        var legacyOwners = jdbc.query("select u.id from users u join company_memberships cm on cm.user_id=u.id "
                        + "where lower(u.email)=? and u.password_hash in ('HASH','HASH_DE_PRUEBA_NO_USAR') "
                        + "and cm.role='OWNER' and cm.status='ACTIVE' "
                        + "order by cm.created_at limit 1",
                (rs, row) -> rs.getObject("id", UUID.class), normalizedEmail);
        if (legacyOwners.isEmpty()) {
            throw new ResourceConflictException("No activatable legacy owner exists for that email");
        }
        UUID userId = legacyOwners.getFirst();
        int updated = jdbc.update("update users set password_hash=? where id=? "
                        + "and password_hash in ('HASH','HASH_DE_PRUEBA_NO_USAR')",
                passwordEncoder.encode(password), userId);
        if (updated != 1) throw new ResourceConflictException("This account has already been activated");
        UUID companyId = jdbc.queryForObject("select company_id from company_memberships where user_id=? "
                + "and role='OWNER' and status='ACTIVE' order by created_at limit 1", UUID.class, userId);
        return issue(userId, companyId, false);
    }

    public List<CompanySummary> companies(UUID userId) {
        return jdbc.query("select c.id,c.name,cm.role from companies c join company_memberships cm on cm.company_id=c.id where cm.user_id=? and cm.status='ACTIVE' order by c.name",
                (rs, row) -> new CompanySummary(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("role")),
                userId);
    }

    private TokenResponse issue(UUID userId, UUID companyId, boolean isPlatformAdmin) {
        Instant now = Instant.now();
        String token = Jwts.builder().subject(userId.toString())
                .claim("companyId", companyId == null ? null : companyId.toString())
                .claim("isPlatformAdmin", isPlatformAdmin)
                .issuedAt(java.util.Date.from(now)).expiration(java.util.Date.from(now.plusSeconds(expirationSeconds)))
                .signWith(signingKey).compact();
        return new TokenResponse(token, "Bearer", expirationSeconds, userId, companyId);
    }

    private record UserCredential(UUID id, String passwordHash, boolean isPlatformAdmin) {}
    public record CompanySummary(UUID id, String name, String role) {}
}

package com.rental.api.commercial;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

import com.rental.api.exception.InvalidRequestException;
import com.rental.api.exception.ResourceNotFoundException;

import jakarta.validation.Valid;

@Service
@Validated
public class CommercialRequestService {
    private final JdbcTemplate jdbc;

    public CommercialRequestService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    public CommercialRequest create(@Valid CommercialRequestInput input) {
        String plan = normalizePlan(input.planCode());
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into commercial_requests (id, company_name, contact_name, phone, email, plan_code)
                values (?,?,?,?,?,?)
                """, id, input.companyName().trim(), input.contactName().trim(), input.phone().trim(),
                input.email().trim().toLowerCase(Locale.ROOT), plan);
        addEvent(id, CommercialStatus.REQUESTED, null);
        return get(id);
    }

    public CommercialRequest get(UUID id) {
        var rows = jdbc.query("select * from commercial_requests where id=?", (rs, row) ->
                new CommercialRequest(rs.getObject("id", UUID.class), rs.getString("company_name"),
                        rs.getString("contact_name"), rs.getString("phone"), rs.getString("email"),
                        rs.getString("plan_code"), CommercialStatus.valueOf(rs.getString("status")),
                        rs.getBigDecimal("amount_received"), rs.getObject("paid_on", LocalDate.class),
                        rs.getObject("paid_through", LocalDate.class), rs.getString("note"),
                        rs.getObject("created_at", OffsetDateTime.class),
                        rs.getObject("updated_at", OffsetDateTime.class)), id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Solicitud comercial no encontrada");
        return rows.getFirst();
    }

    public List<CommercialRequest> list(int limit, int offset) {
        if (limit < 1 || limit > 100 || offset < 0) throw new InvalidRequestException("Paginación inválida");
        return jdbc.query("select * from commercial_requests order by created_at desc, id limit ? offset ?",
                (rs, row) -> new CommercialRequest(rs.getObject("id", UUID.class), rs.getString("company_name"),
                        rs.getString("contact_name"), rs.getString("phone"), rs.getString("email"),
                        rs.getString("plan_code"), CommercialStatus.valueOf(rs.getString("status")),
                        rs.getBigDecimal("amount_received"), rs.getObject("paid_on", LocalDate.class),
                        rs.getObject("paid_through", LocalDate.class), rs.getString("note"),
                        rs.getObject("created_at", OffsetDateTime.class),
                        rs.getObject("updated_at", OffsetDateTime.class)), limit, offset);
    }

    @Transactional
    public CommercialRequest update(UUID id, @Valid CommercialUpdate update) {
        var locked = jdbc.query("select id from commercial_requests where id=? for update",
                (rs, row) -> rs.getObject("id", UUID.class), id);
        if (locked.isEmpty()) throw new ResourceNotFoundException("Solicitud comercial no encontrada");
        String plan = normalizePlan(update.planCode());
        if ((update.status() == CommercialStatus.PAYMENT_CONFIRMED || update.status() == CommercialStatus.ACTIVE)
                && (plan == null || update.amountReceived() == null || update.paidOn() == null
                    || update.paidThrough() == null)) {
            throw new InvalidRequestException("Indica el plan, importe y fechas del pago");
        }
        if (update.paidOn() != null && update.paidThrough() != null
                && update.paidThrough().isBefore(update.paidOn())) {
            throw new InvalidRequestException("La vigencia no puede terminar antes del pago");
        }
        String note = update.note() == null || update.note().isBlank() ? null : update.note().trim();
        jdbc.update("""
                update commercial_requests set plan_code=?, status=?, amount_received=?, paid_on=?,
                paid_through=?, note=?, updated_at=current_timestamp where id=?
                """, plan, update.status().name(), update.amountReceived(), update.paidOn(),
                update.paidThrough(), note, id);
        addEvent(id, update.status(), note);
        return get(id);
    }

    public List<CommercialRequest.Event> events(UUID id) {
        return jdbc.query("""
                select id, status, note, created_at from commercial_request_events
                where request_id=? order by created_at, id
                """, (rs, row) -> new CommercialRequest.Event(rs.getObject("id", UUID.class),
                CommercialStatus.valueOf(rs.getString("status")), rs.getString("note"),
                rs.getObject("created_at", OffsetDateTime.class)), id);
    }

    private String normalizePlan(String value) {
        if (value == null || value.isBlank()) return null;
        String plan = value.trim().toUpperCase(Locale.ROOT);
        Integer count = jdbc.queryForObject("select count(*) from platform_plans where code=?", Integer.class, plan);
        if (count == null || count == 0) throw new InvalidRequestException("Plan no encontrado");
        return plan;
    }

    private void addEvent(UUID id, CommercialStatus status, String note) {
        jdbc.update("insert into commercial_request_events (id, request_id, status, note) values (?,?,?,?)",
                UUID.randomUUID(), id, status.name(), note);
    }
}

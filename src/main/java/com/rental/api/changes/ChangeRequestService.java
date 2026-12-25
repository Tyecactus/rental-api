package com.rental.api.changes;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.rental.api.exception.ResourceConflictException;
import com.rental.api.exception.ResourceNotFoundException;

@Service
public class ChangeRequestService {
    private final JdbcTemplate jdbc;

    public ChangeRequestService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<ChangeRequest> list(UUID companyId) {
        return jdbc.query("select id,category,title,description,status,quote_amount,quote_notes,created_at "
                + "from company_change_requests where company_id=? order by created_at desc",
                (rs, row) -> map(rs), companyId);
    }

    private ChangeRequest map(ResultSet rs) throws SQLException {
        UUID id = rs.getObject("id", UUID.class);
        var events = jdbc.query("select status,note,created_at from company_change_events "
                + "where request_id=? order by created_at,id", (event, row) ->
                    new ChangeRequest.Event(event.getString("status"), event.getString("note"),
                            event.getObject("created_at", OffsetDateTime.class)), id);
        return new ChangeRequest(id, TicketCategory.valueOf(rs.getString("category")), rs.getString("title"), rs.getString("description"), rs.getString("status"),
                rs.getBigDecimal("quote_amount"), rs.getString("quote_notes"),
                rs.getObject("created_at", OffsetDateTime.class), events);
    }

    private ChangeRequest get(UUID companyId, UUID id) {
        var rows = jdbc.query("select id,category,title,description,status,quote_amount,quote_notes,created_at "
                + "from company_change_requests where company_id=? and id=?", (rs, row) -> map(rs), companyId, id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Solicitud no encontrada");
        return rows.getFirst();
    }

    @Transactional
    public ChangeRequest create(UUID companyId, ChangeRequestInput input) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into company_change_requests (id,company_id,category,title,description,status) values (?,?,?,?,?,'REQUESTED')",
                id, companyId, input.category().name(), input.title().trim(), input.description().trim());
        event(id, "REQUESTED", null);
        return get(companyId, id);
    }

    @Transactional
    public ChangeRequest decide(UUID companyId, UUID id, ChangeDecision decision) {
        String status = decision.approved() ? "APPROVED" : "DECLINED";
        int changed = jdbc.update("update company_change_requests set status=?,updated_at=current_timestamp "
                + "where company_id=? and id=? and status='QUOTED'", status, companyId, id);
        if (changed == 0) {
            get(companyId, id);
            throw new ResourceConflictException("La solicitud debe tener una cotización pendiente de respuesta");
        }
        event(id, status, decision.note());
        return get(companyId, id);
    }

    private void event(UUID id, String status, String note) {
        jdbc.update("insert into company_change_events (id,request_id,status,note) values (?,?,?,?)",
                UUID.randomUUID(), id, status, note == null || note.isBlank() ? null : note.trim());
    }
}

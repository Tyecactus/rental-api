package com.rental.api.changes;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record ChangeRequest(UUID id, TicketCategory category, String title, String description, String status,
        BigDecimal quoteAmount, String quoteNotes, OffsetDateTime createdAt, List<Event> events) {
    public record Event(String status, String note, OffsetDateTime createdAt) {}
}

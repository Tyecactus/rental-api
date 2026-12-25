package com.rental.api.media;

import java.time.OffsetDateTime;
import java.util.UUID;

public record ReservationMedia(UUID id, HandoverKind kind, String fileName,
        String contentType, int fileSize, OffsetDateTime createdAt) {}

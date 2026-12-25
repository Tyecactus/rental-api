package com.rental.api.changes;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ChangeRequestInput(@NotNull TicketCategory category, @NotBlank @Size(max = 120) String title,
        @NotBlank @Size(max = 2000) String description) {}

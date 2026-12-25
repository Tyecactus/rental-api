package com.rental.api.changes;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ChangeDecision(@NotNull Boolean approved, @Size(max = 1000) String note) {}

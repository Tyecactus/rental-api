package com.rental.api.company;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record AppearanceRequest(@NotBlank @Pattern(regexp = "^#[0-9a-fA-F]{6}$") String brandColor) {}

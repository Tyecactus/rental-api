package com.rental.api.auth;

import java.util.UUID;

public record TokenResponse(String accessToken, String tokenType, long expiresIn, UUID userId, UUID companyId) {}

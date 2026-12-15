package com.rental.api.auth;

import java.util.UUID;

public record MemberResponse(UUID userId, String email, String fullName, String role, String status) {}

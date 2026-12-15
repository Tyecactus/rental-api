package com.rental.api.auth;

import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

@Component
public class AuthenticatedUser {
    public UUID id(Authentication authentication) {
        return UUID.fromString(authentication.getName());
    }
}

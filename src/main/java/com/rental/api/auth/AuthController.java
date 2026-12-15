package com.rental.api.auth;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService authService;
    private final AuthenticatedUser authenticatedUser;
    public AuthController(AuthService authService, AuthenticatedUser authenticatedUser) {
        this.authService = authService;
        this.authenticatedUser = authenticatedUser;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public TokenResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/login")
    public TokenResponse login(@Valid @RequestBody AuthRequest request) {
        return authService.login(request);
    }

    @PostMapping("/bootstrap")
    public TokenResponse bootstrap(@Valid @RequestBody BootstrapRequest request,
            @RequestHeader("X-Bootstrap-Secret") String bootstrapSecret, HttpServletRequest httpRequest) {
        String remoteAddress = httpRequest.getRemoteAddr();
        if (!"127.0.0.1".equals(remoteAddress) && !"::1".equals(remoteAddress)
                && !"0:0:0:0:0:0:0:1".equals(remoteAddress)) {
            throw new com.rental.api.exception.ForbiddenOperationException(
                    "Legacy account activation is only available from this computer");
        }
        return authService.bootstrapLegacyOwner(request.email(), request.password(), bootstrapSecret);
    }

    @GetMapping("/companies")
    public List<AuthService.CompanySummary> companies(Authentication authentication) {
        UUID userId = authenticatedUser.id(authentication);
        return authService.companies(userId);
    }
}

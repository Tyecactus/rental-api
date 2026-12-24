package com.rental.api.controller;

import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.company.AppearanceRequest;
import com.rental.api.company.CompanyAppearance;
import com.rental.api.company.CompanyAppearanceService;
import com.rental.api.exception.ForbiddenOperationException;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/companies/{companyId}/appearance")
public class CompanyAppearanceController {
    private final CompanyAppearanceService appearance;
    private final CompanyAccessService access;
    private final AuthenticatedUser user;

    public CompanyAppearanceController(CompanyAppearanceService appearance, CompanyAccessService access, AuthenticatedUser user) {
        this.appearance = appearance;
        this.access = access;
        this.user = user;
    }

    @GetMapping
    public CompanyAppearance get(@PathVariable UUID companyId, Authentication authentication) {
        access.requireMembership(user.id(authentication), companyId);
        return appearance.get(companyId);
    }

    @PutMapping
    public CompanyAppearance update(@PathVariable UUID companyId, @Valid @RequestBody AppearanceRequest request,
            Authentication authentication) {
        requireOwner(companyId, authentication);
        return appearance.update(companyId, request.brandColor());
    }

    @GetMapping(value = "/logo", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> logo(@PathVariable UUID companyId, Authentication authentication) {
        access.requireMembership(user.id(authentication), companyId);
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).body(appearance.logo(companyId));
    }

    @PostMapping(value = "/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CompanyAppearance uploadLogo(@PathVariable UUID companyId, @RequestParam("file") MultipartFile file,
            Authentication authentication) {
        requireOwner(companyId, authentication);
        return appearance.saveLogo(companyId, file);
    }

    @DeleteMapping("/logo")
    public CompanyAppearance removeLogo(@PathVariable UUID companyId, Authentication authentication) {
        requireOwner(companyId, authentication);
        return appearance.removeLogo(companyId);
    }

    private void requireOwner(UUID companyId, Authentication authentication) {
        if (!"OWNER".equals(access.requireManager(user.id(authentication), companyId))) {
            throw new ForbiddenOperationException("Solo el propietario puede cambiar la apariencia");
        }
    }
}

package com.rental.api.controller;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.media.HandoverKind;
import com.rental.api.media.ReservationMedia;
import com.rental.api.media.ReservationMediaService;

@RestController
@RequestMapping("/api/v1/reservations/{reservationId}/media")
public class ReservationMediaController {
    private final ReservationMediaService media;
    private final CompanyAccessService access;
    private final AuthenticatedUser user;

    public ReservationMediaController(ReservationMediaService media, CompanyAccessService access, AuthenticatedUser user) {
        this.media = media;
        this.access = access;
        this.user = user;
    }

    @GetMapping
    public List<ReservationMedia> list(@PathVariable UUID reservationId, @RequestHeader("X-Company-Id") UUID companyId,
            Authentication authentication) {
        access.requireMembership(user.id(authentication), companyId);
        return media.list(companyId, reservationId);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ReservationMedia add(@PathVariable UUID reservationId, @RequestHeader("X-Company-Id") UUID companyId,
            @RequestParam HandoverKind kind, @RequestParam("file") MultipartFile file, Authentication authentication) {
        access.requireMembership(user.id(authentication), companyId);
        return media.add(companyId, reservationId, kind, file);
    }

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> get(@PathVariable UUID reservationId, @PathVariable UUID id,
            @RequestHeader("X-Company-Id") UUID companyId, Authentication authentication) {
        access.requireMembership(user.id(authentication), companyId);
        var file = media.get(companyId, reservationId, id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.contentType()))
                .header("Content-Disposition", ContentDisposition.inline().filename(file.fileName(), StandardCharsets.UTF_8).build().toString())
                .body(file.content());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID reservationId, @PathVariable UUID id,
            @RequestHeader("X-Company-Id") UUID companyId, Authentication authentication) {
        access.requireManager(user.id(authentication), companyId);
        media.remove(companyId, reservationId, id);
    }
}

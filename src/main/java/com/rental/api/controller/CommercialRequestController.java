package com.rental.api.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.commercial.CommercialRequestInput;
import com.rental.api.commercial.CommercialRequestService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/v1/commercial-requests")
public class CommercialRequestController {
    private final CommercialRequestService requests;

    public CommercialRequestController(CommercialRequestService requests) {
        this.requests = requests;
    }

    @PostMapping
    public ResponseEntity<Void> submit(@Valid @RequestBody CommercialRequestInput input) {
        requests.create(input);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }
}

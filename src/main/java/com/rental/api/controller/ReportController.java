package com.rental.api.controller;

import java.time.OffsetDateTime;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.rental.api.auth.AuthenticatedUser;
import com.rental.api.auth.CompanyAccessService;
import com.rental.api.report.OperationReport;
import com.rental.api.report.ReportService;

@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {
    private final ReportService reports;
    private final CompanyAccessService companyAccess;
    private final AuthenticatedUser authenticatedUser;

    public ReportController(ReportService reports, CompanyAccessService companyAccess, AuthenticatedUser authenticatedUser) {
        this.reports = reports;
        this.companyAccess = companyAccess;
        this.authenticatedUser = authenticatedUser;
    }

    @GetMapping("/operations")
    public OperationReport operations(@RequestParam OffsetDateTime from, @RequestParam OffsetDateTime until,
            Authentication authentication, @RequestHeader("X-Company-Id") UUID companyId) {
        companyAccess.requireMembership(authenticatedUser.id(authentication), companyId);
        return reports.report(companyId, from, until);
    }
}

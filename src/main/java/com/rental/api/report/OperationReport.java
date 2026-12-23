package com.rental.api.report;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

public record OperationReport(OffsetDateTime from, OffsetDateTime until, List<CurrencyTotals> currencies) {
    public record CurrencyTotals(String currency, long reservations, long cancelled, long completed,
            BigDecimal bookedAmount, BigDecimal netPayments, BigDecimal netDeposits) {}
}

package com.rental.api.report;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import com.rental.api.exception.InvalidRequestException;

@Service
public class ReportService {
    private final JdbcTemplate jdbc;

    public ReportService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public OperationReport report(UUID companyId, OffsetDateTime from, OffsetDateTime until) {
        if (from == null || until == null || !until.isAfter(from)
                || Duration.between(from, until).compareTo(Duration.ofDays(367)) > 0) {
            throw new InvalidRequestException("Choose a valid report period of up to one year");
        }
        var totals = jdbc.query("""
                with bookings as (
                    select currency, count(*) as reservations,
                        count(*) filter (where status='CANCELLED') as cancelled,
                        count(*) filter (where status='COMPLETED') as completed,
                        coalesce(sum(total_amount) filter (where status <> 'CANCELLED'), 0) as booked
                    from reservations where company_id=? and starts_at >= ? and starts_at < ?
                    group by currency
                ), movements as (
                    select r.currency,
                        sum(case when p.entry_type in ('PAYMENT','BOOKING_DEPOSIT') then p.amount
                            when p.entry_type='PAYMENT_REFUND' then -p.amount else 0 end) as payments,
                        sum(case when p.entry_type='DEPOSIT' then p.amount
                            when p.entry_type='DEPOSIT_REFUND' then -p.amount else 0 end) as deposits
                    from rental_payments p join reservations r on r.id=p.reservation_id and r.company_id=p.company_id
                    where p.company_id=? and p.created_at >= ? and p.created_at < ?
                    group by r.currency
                )
                select coalesce(b.currency,m.currency) as currency, coalesce(b.reservations,0) as reservations,
                    coalesce(b.cancelled,0) as cancelled, coalesce(b.completed,0) as completed,
                    coalesce(b.booked,0) as booked, coalesce(m.payments,0) as payments,
                    coalesce(m.deposits,0) as deposits
                from bookings b full outer join movements m on b.currency=m.currency order by currency
                """, (rs, row) -> new OperationReport.CurrencyTotals(rs.getString("currency").trim(),
                    rs.getLong("reservations"), rs.getLong("cancelled"), rs.getLong("completed"),
                    rs.getBigDecimal("booked"), rs.getBigDecimal("payments"), rs.getBigDecimal("deposits")),
                companyId, from, until, companyId, from, until);
        return new OperationReport(from, until, totals);
    }
}

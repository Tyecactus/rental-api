#!/usr/bin/env python3
"""Record a commercial quote or completion in the local Rental database."""
import argparse
import subprocess
from decimal import Decimal, InvalidOperation
from uuid import UUID


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", default="rental_db")
    actions = parser.add_subparsers(dest="action", required=True)
    quote = actions.add_parser("quote")
    quote.add_argument("id", type=UUID)
    quote.add_argument("--amount", required=True, help="Importe en DOP")
    quote.add_argument("--note", required=True, help="Condiciones y alcance")
    complete = actions.add_parser("complete")
    complete.add_argument("id", type=UUID)
    complete.add_argument("--note", required=True, help="Resultado del cambio")
    review = actions.add_parser("review")
    review.add_argument("id", type=UUID)
    review.add_argument("--note", required=True, help="Nota de revisión")
    args = parser.parse_args()
    if not args.note.strip() or len(args.note) > 1000:
        parser.error("La nota debe tener entre 1 y 1000 caracteres")
    variables = ["-v", f"request_id={args.id}", "-v", f"note={args.note}"]
    if args.action == "quote":
        try:
            amount = Decimal(args.amount)
            if not amount.is_finite() or amount < 0 or amount > Decimal("9999999999.99") or amount.as_tuple().exponent < -2:
                raise ValueError
        except (InvalidOperation, ValueError):
            parser.error("El importe debe ser positivo o cero y tener hasta dos decimales")
        variables += ["-v", f"amount={amount}"]
        update = """update company_change_requests set status='QUOTED', quote_amount=:'amount'::numeric,
                    quote_notes=:'note', updated_at=current_timestamp
                    where id=:'request_id'::uuid and status='REQUESTED' returning id"""
        status = "QUOTED"
    elif args.action == "review":
        update = """update company_change_requests set status='IN_REVIEW', updated_at=current_timestamp
                    where id=:'request_id'::uuid and status='REQUESTED' returning id"""
        status = "IN_REVIEW"
    else:
        update = """update company_change_requests set status='COMPLETED', updated_at=current_timestamp
                    where id=:'request_id'::uuid and status in ('APPROVED','IN_REVIEW') returning id"""
        status = "COMPLETED"
    sql = f"""with changed as ({update}), recorded as (
        insert into company_change_events (id,request_id,status,note)
        select gen_random_uuid(), id, '{status}', :'note' from changed returning request_id
    ) select count(*) from recorded;"""
    result = subprocess.run(["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1",
                             *variables, "-d", args.database], input=sql, text=True, capture_output=True)
    if result.returncode:
        raise SystemExit(result.stderr.strip())
    if result.stdout.strip() != "1":
        raise SystemExit("No se encontró la solicitud en el estado requerido.")
    print("Solicitud actualizada.")


if __name__ == "__main__":
    main()

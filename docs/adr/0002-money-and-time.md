# ADR-0002: Money and time rules
- Status: accepted (rounding rule awaiting owner/accountant confirmation)

Decimal only; 2dp; ROUND_HALF_UP in one helper (`apps/core/domain/money.py`); API carries money as strings;
amounts bounded to NUMERIC(14,2). Store UTC; display Asia/Kolkata; Indian FY starts 1 April.
Append-only money records with reversals will follow in Stage 2.

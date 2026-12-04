# Stage 6 — Communications, Follow-Up Reminders & Message Helpers

## Key Design Decisions

- **Recording-only by design:** Owners place calls or send WhatsApp/SMS/email/letters from their own apps and record honest, dated logs inside DueDossier. No messaging provider setup, per-message cost, or collections-agency tooling.
- **Immutable original logs + visible amendments:** Saved `CommunicationEntry` rows cannot be updated or deleted (enforced in ORM and PostgreSQL `BEFORE UPDATE OR DELETE` triggers). Corrections append `CommunicationAmendment` rows so original text always stays visible, and every creation/amendment logs to the Stage 2 `AuditEvent` diary.
- **Two-dates timeline guard (`occurred_at <= recorded_at`):** Both the domain validator (`apps/core/domain/communications.py`) and PostgreSQL `CheckConstraint` guarantee the happened timestamp cannot accidentally sit in the future after the entered timestamp. Upcoming actions belong in `FollowUpReminder`.
- **Asia/Kolkata reminder classification:** `FollowUpReminder` buckets (`overdue`, `due_today`, `due_tomorrow`, `upcoming`) evaluate strictly against `ist_today()`. Home displays **Follow-ups due today** and links to `/follow-ups`, and marking a reminder done prompts the owner to log the call right away.
- **Copy-only courteous message helpers:** Three pre-filled, factual wordings (`friendly_before_due`, `polite_overdue`, `formal_notice_summary`) substitute customer name, invoice number, INR balance, and days late without threats, ready for Hindi (`hi`) and Malayalam (`ml`) translations later.
- **Privacy & call recording care:** All logs, contacts, reminders, and drafts are tenant-isolated by `business_id`; viewing communication entries/histories writes `communication.viewed` / `communication.history_viewed` to `AuditEvent`. DueDossier does not record calls, and uploading or attaching audio recordings (`.mp3`, `.m4a`, `.wav`, `.ogg`, `.amr`) displays a consent notice flagged for legal review.

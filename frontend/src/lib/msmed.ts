export const MSMED_INFORMATIONAL_NOTICE =
  "Informational reference under MSMED Section 15 rules only — not legal advice.";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function addDaysIso(isoDate: string, days: number): string {
  const m = DATE_RE.exec(isoDate.trim());
  if (!m) throw new Error(`Invalid date: ${isoDate}`);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export interface TermsPreview {
  agreedDueDate: string;
  msmedApplies: boolean;
  legalCapDays: number | null;
  legalLimitDate: string | null;
  exceedsLegalCap: boolean;
  daysOverCap: number;
  notice: string;
}

export function previewPaymentTerms({
  saleDate,
  creditDays,
  termsWritten,
  enterpriseType,
}: {
  saleDate: string;
  creditDays: number;
  termsWritten: boolean;
  enterpriseType: string;
}): TermsPreview | null {
  if (!DATE_RE.test(saleDate.trim())) return null;
  if (!Number.isInteger(creditDays) || creditDays < 0 || creditDays > 3650) return null;

  const agreedDueDate = addDaysIso(saleDate, creditDays);
  const normalizedType = enterpriseType.trim().toLowerCase();
  const msmedApplies = normalizedType === "micro" || normalizedType === "small";

  if (!msmedApplies) {
    return {
      agreedDueDate,
      msmedApplies: false,
      legalCapDays: null,
      legalLimitDate: null,
      exceedsLegalCap: false,
      daysOverCap: 0,
      notice: "MSMED 45-day cap applies only to micro and small suppliers.",
    };
  }

  const legalCapDays = termsWritten ? 45 : 15;
  const legalLimitDate = addDaysIso(saleDate, legalCapDays);
  const exceedsLegalCap = creditDays > legalCapDays;
  const daysOverCap = Math.max(0, creditDays - legalCapDays);
  const notice = exceedsLegalCap
    ? `Agreed terms (${creditDays} days) exceed the ${legalCapDays}-day MSMED limit by ${daysOverCap} days. ${MSMED_INFORMATIONAL_NOTICE}`
    : MSMED_INFORMATIONAL_NOTICE;

  return {
    agreedDueDate,
    msmedApplies: true,
    legalCapDays,
    legalLimitDate,
    exceedsLegalCap,
    daysOverCap,
    notice,
  };
}

import { describe, expect, it } from "vitest";
import { addDaysIso, previewPaymentTerms } from "./msmed";

describe("msmed preview helper", () => {
  it("computes written 45-day cap and flags agreements over cap", () => {
    expect(addDaysIso("2026-11-01", 30)).toBe("2026-12-01");

    const ok = previewPaymentTerms({
      saleDate: "2026-11-01",
      creditDays: 30,
      termsWritten: true,
      enterpriseType: "micro",
    });
    expect(ok).toMatchObject({
      agreedDueDate: "2026-12-01",
      legalCapDays: 45,
      legalLimitDate: "2026-12-16",
      exceedsLegalCap: false,
    });

    const over = previewPaymentTerms({
      saleDate: "2026-11-01",
      creditDays: 60,
      termsWritten: true,
      enterpriseType: "small",
    });
    expect(over).toMatchObject({
      agreedDueDate: "2026-12-31",
      legalLimitDate: "2026-12-16",
      exceedsLegalCap: true,
      daysOverCap: 15,
    });
    expect(over?.notice.toLowerCase()).toContain("not legal advice");
  });

  it("uses 15-day statutory cap when terms are verbal", () => {
    const verbal = previewPaymentTerms({
      saleDate: "2026-11-01",
      creditDays: 30,
      termsWritten: false,
      enterpriseType: "micro",
    });
    expect(verbal).toMatchObject({
      agreedDueDate: "2026-12-01",
      legalCapDays: 15,
      legalLimitDate: "2026-11-16",
      exceedsLegalCap: true,
      daysOverCap: 15,
    });
  });

  it("returns null on invalid date or negative credit days", () => {
    expect(
      previewPaymentTerms({
        saleDate: "",
        creditDays: 30,
        termsWritten: true,
        enterpriseType: "micro",
      }),
    ).toBeNull();
    expect(
      previewPaymentTerms({
        saleDate: "2026-11-01",
        creditDays: -5,
        termsWritten: true,
        enterpriseType: "micro",
      }),
    ).toBeNull();
  });
});

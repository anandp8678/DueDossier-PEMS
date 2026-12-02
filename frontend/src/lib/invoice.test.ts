import { describe, expect, it } from "vitest";
import { inrToPaise, paiseToInr, previewLine, sumLines } from "./invoice";

describe("invoice line preview", () => {
  it("matches the backend rounding (same cases as tests/domain/test_receivables.py)", () => {
    const a = previewLine("3", "33.33", "18")!;
    expect(paiseToInr(a.taxablePaise)).toBe("99.99");
    expect(paiseToInr(a.taxPaise)).toBe("18.00"); // 17.9982 -> 18.00
    const b = previewLine("0.333", "10.00", "5")!;
    expect(paiseToInr(b.taxablePaise)).toBe("3.33");
    expect(paiseToInr(b.taxPaise)).toBe("0.17"); // 0.1665 -> 0.17 half up
  });

  it("sums lines and keeps tax separate", () => {
    const totals = sumLines([previewLine("2", "100", "18"), previewLine("1", "50", "0")]);
    expect(totals).toEqual({ subtotal: "250.00", tax: "36.00", total: "286.00" });
  });

  it("ignores lines that are not valid yet", () => {
    expect(previewLine("0", "10", "0")).toBeNull();
    expect(previewLine("1.2345", "10", "0")).toBeNull();
    expect(previewLine("1", "10.123", "0")).toBeNull();
    expect(previewLine("1", "10", "100.01")).toBeNull();
    expect(previewLine("abc", "10", "0")).toBeNull();
    expect(sumLines([null, previewLine("1", "10", "")]).total).toBe("10.00");
  });

  it("converts rupee strings to paise and back without floats", () => {
    expect(inrToPaise("1250.5")).toBe(125050n);
    expect(inrToPaise("0.07")).toBe(7n);
    expect(inrToPaise("1.234")).toBeNull();
    expect(paiseToInr(-5n)).toBe("-0.05");
  });
});

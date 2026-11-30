import { describe, expect, it } from "vitest";
import { formatInr } from "./money";

describe("formatInr", () => {
  it.each([
    ["0.00", "₹0.00"], ["999.00", "₹999.00"], ["1000.00", "₹1,000.00"],
    ["100000.00", "₹1,00,000.00"], ["1234567.50", "₹12,34,567.50"],
    ["-12345.67", "-₹12,345.67"], ["999999999999.99", "₹9,99,99,99,99,999.99"],
  ])("%s -> %s", (i, o) => expect(formatInr(i)).toBe(o));

  it("rejects floats/garbage", () => {
    expect(() => formatInr("1.5")).toThrow();
    expect(() => formatInr("abc")).toThrow();
  });
});

import { expect, it } from "vitest";
import { formatDateIn } from "./dates";

it("formats in IST (UTC evening rolls to next IST day)", () => {
  expect(formatDateIn("2026-03-31T20:00:00Z")).toBe("01-04-2026");
});

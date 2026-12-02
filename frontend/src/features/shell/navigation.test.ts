import { describe, expect, it } from "vitest";
import {
  DEFAULT_STAGE_FLAGS,
  QUICK_ADD_ACTIONS,
  getMobileBarItems,
  getMobileMoreNavItems,
  getVisiblePrimaryNavItems,
  isStageEnabled,
} from "./navigation";

describe("shell navigation stage gating", () => {
  it("shows only Home in primary nav at Stage 2 and includes Settings in bottom bar", () => {
    const primary = getVisiblePrimaryNavItems(DEFAULT_STAGE_FLAGS);
    expect(primary.map((i) => i.label)).toEqual(["Home"]);

    const mobile = getMobileBarItems(DEFAULT_STAGE_FLAGS);
    expect(mobile.map((i) => i.label)).toEqual(["Home", "Add", "Settings", "More"]);
    expect(getMobileMoreNavItems(DEFAULT_STAGE_FLAGS)).toEqual([]);
  });

  it("reveals Customers and Transactions once Stage 3 is enabled", () => {
    const stage3 = { ...DEFAULT_STAGE_FLAGS, parties: true, commerce: true };
    expect(getVisiblePrimaryNavItems(stage3).map((i) => i.label)).toEqual([
      "Home",
      "Customers",
      "Transactions",
    ]);

    const mobile = getMobileBarItems(stage3);
    expect(mobile.map((i) => i.label)).toEqual(["Home", "Customers", "Add", "Settings", "More"]);
    expect(getMobileMoreNavItems(stage3).map((i) => i.label)).toEqual(["Transactions"]);
  });

  it("shows full laptop nav order and 5-icon phone bar with Reports and More overflow", () => {
    const allStages = {
      parties: true,
      commerce: true,
      receivables: true,
      evidence: true,
      cases: true,
      reporting: true,
    };
    expect(getVisiblePrimaryNavItems(allStages).map((i) => i.label)).toEqual([
      "Home",
      "Overdue",
      "Customers",
      "Transactions",
      "Invoices",
      "Payments",
      "Evidence",
      "Cases",
      "Reports",
    ]);

    const mobile = getMobileBarItems(allStages);
    expect(mobile.map((i) => i.label)).toEqual(["Home", "Customers", "Add", "Reports", "More"]);
    expect(getMobileMoreNavItems(allStages).map((i) => i.label)).toEqual([
      "Overdue",
      "Transactions",
      "Invoices",
      "Payments",
      "Evidence",
      "Cases",
      "Settings",
    ]);
  });

  it("marks quick add actions enabled only when their stage is built", () => {
    const byId = Object.fromEntries(
      QUICK_ADD_ACTIONS.map((a) => [a.id, isStageEnabled(DEFAULT_STAGE_FLAGS, a.stage)]),
    );
    expect(byId).toEqual({
      new_customer: false,
      new_transaction: false,
      record_payment: false,
      business_details: true,
    });
  });
});

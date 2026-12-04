export type StageKey =
  | "parties"
  | "commerce"
  | "receivables"
  | "evidence"
  | "communications"
  | "cases"
  | "reporting";

export interface StageFlags {
  parties: boolean;
  commerce: boolean;
  receivables: boolean;
  evidence: boolean;
  communications?: boolean;
  cases: boolean;
  reporting: boolean;
}

export const DEFAULT_STAGE_FLAGS: StageFlags = {
  parties: false,
  commerce: false,
  receivables: false,
  evidence: false,
  communications: false,
  cases: false,
  reporting: false,
};

export type NavIconId =
  | "home"
  | "overdue"
  | "customers"
  | "transactions"
  | "invoices"
  | "payments"
  | "evidence"
  | "cases"
  | "reports"
  | "settings";

export interface NavItem {
  id: NavIconId;
  label: string;
  to: string;
  stage?: StageKey;
}

/** Canonical laptop sidebar order; items appear only once their stage is built. */
export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { id: "home", label: "Home", to: "/home" },
  { id: "overdue", label: "Overdue", to: "/overdue", stage: "receivables" },
  { id: "customers", label: "Customers", to: "/customers", stage: "parties" },
  { id: "transactions", label: "Transactions", to: "/transactions", stage: "commerce" },
  { id: "invoices", label: "Invoices", to: "/invoices", stage: "receivables" },
  { id: "payments", label: "Payments", to: "/payments", stage: "receivables" },
  { id: "evidence", label: "Evidence", to: "/evidence", stage: "evidence" },
  { id: "cases", label: "Cases", to: "/cases", stage: "cases" },
  { id: "reports", label: "Reports", to: "/reports", stage: "reporting" },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  id: "settings",
  label: "Settings",
  to: "/settings",
};

export interface NavSectionGroup {
  id: "overview" | "ledger" | "dossier";
  label: string;
  itemIds: readonly NavIconId[];
}

export const NAV_SECTION_GROUPS: readonly NavSectionGroup[] = [
  { id: "overview", label: "Overview", itemIds: ["home", "overdue"] },
  {
    id: "ledger",
    label: "Ledger",
    itemIds: ["customers", "transactions", "invoices", "payments"],
  },
  { id: "dossier", label: "Dossier", itemIds: ["evidence", "cases", "reports"] },
];

export function getBusinessInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "DD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export interface QuickAddAction {
  id: "new_customer" | "new_transaction" | "record_payment" | "business_details";
  label: string;
  description: string;
  to: string;
  stage?: StageKey;
  upcomingLabel?: string;
}

export const QUICK_ADD_ACTIONS: readonly QuickAddAction[] = [
  {
    id: "new_customer",
    label: "New customer",
    description: "Add a buyer or customer record",
    to: "/customers?new=1",
    stage: "parties",
    upcomingLabel: "Stage 3",
  },
  {
    id: "new_transaction",
    label: "New transaction",
    description: "Record a sale or delivery",
    to: "/transactions?new=1",
    stage: "commerce",
    upcomingLabel: "Stage 3",
  },
  {
    id: "record_payment",
    label: "Record payment",
    description: "Log money received against an invoice",
    to: "/payments?new=1",
    stage: "receivables",
    upcomingLabel: "Stage 4",
  },
  {
    id: "business_details",
    label: "Business details",
    description: "Update GSTIN, Udyam or business profile",
    to: "/settings",
  },
];

export function isStageEnabled(flags: StageFlags, stage?: StageKey): boolean {
  return stage === undefined ? true : Boolean(flags[stage]);
}

export function getVisiblePrimaryNavItems(flags: StageFlags): NavItem[] {
  return PRIMARY_NAV_ITEMS.filter((item) => isStageEnabled(flags, item.stage));
}

export type MobileBarSlot =
  | { kind: "link"; id: NavIconId; label: string; to: string }
  | { kind: "action"; id: "add" | "more"; label: string };

/**
 * Collapse desktop navigation cleanly into 4 or 5 phone bottom-bar items:
 * Home, Customers (when built), Add, Reports (when built) / Settings, and More.
 */
export function getMobileBarItems(flags: StageFlags): MobileBarSlot[] {
  const slots: MobileBarSlot[] = [{ kind: "link", id: "home", label: "Home", to: "/home" }];

  if (flags.parties) {
    slots.push({ kind: "link", id: "customers", label: "Customers", to: "/customers" });
  }

  slots.push({ kind: "action", id: "add", label: "Add" });

  if (flags.reporting) {
    slots.push({ kind: "link", id: "reports", label: "Reports", to: "/reports" });
  } else {
    slots.push({ kind: "link", id: "settings", label: "Settings", to: "/settings" });
  }

  slots.push({ kind: "action", id: "more", label: "More" });
  return slots;
}

/** Extra navigation items placed inside the mobile "More" sheet. */
export function getMobileMoreNavItems(flags: StageFlags): NavItem[] {
  const pinnedIds = new Set(
    getMobileBarItems(flags)
      .filter((s): s is Extract<MobileBarSlot, { kind: "link" }> => s.kind === "link")
      .map((s) => s.id),
  );
  return [...getVisiblePrimaryNavItems(flags), SETTINGS_NAV_ITEM].filter(
    (item) => !pinnedIds.has(item.id),
  );
}

import { Link, NavLink } from "react-router-dom";
import { NavIcon } from "@/components/ui/icons";
import type { OnboardingProgress } from "@/features/workspace/api";
import { cn } from "@/lib/cn";
import {
  NAV_SECTION_GROUPS,
  type NavIconId,
  SETTINGS_NAV_ITEM,
  type StageFlags,
  getVisiblePrimaryNavItems,
} from "./navigation";

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return cn(
    "group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all",
    isActive
      ? "bg-gradient-to-r from-[#2962ff] to-[#4b83ff] text-white font-semibold shadow-[0_6px_18px_rgba(41,98,255,0.42)]"
      : "text-slate-300 hover:bg-white/8 hover:text-white",
  );
}

const STAGE_PROGRESS_KEYS = [
  "parties",
  "commerce",
  "receivables",
  "evidence",
  "communications",
  "cases",
  "reporting",
] as const;

export function SidebarNav({
  capabilities,
  businessName = "DueDossier",
  enterpriseType = "micro",
  onboarding,
  badges = {},
}: {
  capabilities: StageFlags;
  businessName?: string;
  enterpriseType?: string;
  onboarding?: OnboardingProgress;
  badges?: Partial<Record<NavIconId, number>>;
}) {
  const primaryItems = getVisiblePrimaryNavItems(capabilities);
  const byId = new Map(primaryItems.map((item) => [item.id, item]));

  const isOnboardingStage = onboarding && (!capabilities.parties || !capabilities.commerce);
  const completedOnboardingSteps = onboarding
    ? Number(onboarding.has_business_details) +
      Number(onboarding.has_customers) +
      Number(onboarding.has_transactions)
    : 0;
  const activeStageCount = STAGE_PROGRESS_KEYS.filter((k) => Boolean(capabilities[k])).length;

  const progressLabel = isOnboardingStage ? "Setup" : "Workspace";
  const progressValueText = isOnboardingStage
    ? `${completedOnboardingSteps} of 3 steps`
    : `${activeStageCount} of ${STAGE_PROGRESS_KEYS.length} stages`;
  const progressPct = isOnboardingStage
    ? Math.round((completedOnboardingSteps / 3) * 100)
    : Math.max(14, Math.round((activeStageCount / STAGE_PROGRESS_KEYS.length) * 100));

  return (
    <aside
      aria-label="Primary sidebar"
      className="dd-glass-dark hidden rounded-3xl text-slate-200 md:sticky md:top-3 md:flex md:h-[calc(100vh-1.5rem)] md:w-60 md:shrink-0 md:flex-col lg:top-4 lg:h-[calc(100vh-2rem)] xl:w-64"
    >
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <Link to="/home" className="flex min-w-0 items-center gap-3 group">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-white shadow-[0_6px_18px_rgba(47,107,255,0.45)]"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth={2}>
              <path d="M7 4h8l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
              <path d="M14 4v4h4" />
              <path d="M9.5 13h5" />
              <path d="M9.5 16.5h3.5" />
            </svg>
          </span>
          <div className="min-w-0">
            <span className="block truncate text-base font-bold tracking-tight text-white group-hover:text-blue-200">
              DueDossier
            </span>
            <span className="block truncate text-[11px] text-slate-400">
              {businessName} · <span className="capitalize">{enterpriseType}</span>
            </span>
          </div>
        </Link>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {NAV_SECTION_GROUPS.map((group) => {
          const items = group.itemIds
            .map((id) => byId.get(id))
            .filter((item): item is NonNullable<typeof item> => Boolean(item));
          if (items.length === 0) return null;

          return (
            <div key={group.id} className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {group.label}
              </p>
              {items.map((item) => {
                const badge = badges[item.id];
                return (
                  <NavLink key={item.id} to={item.to} className={navLinkClass}>
                    {({ isActive }) => (
                      <>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <NavIcon
                            id={item.id}
                            className={cn(
                              "h-[18px] w-[18px] shrink-0 transition-opacity",
                              isActive ? "opacity-100" : "opacity-75 group-hover:opacity-100",
                            )}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badge !== undefined && badge > 0 && (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-white/10 text-slate-200",
                            )}
                          >
                            {badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-white/10 px-3 py-3">
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            System
          </p>
          <NavLink to={SETTINGS_NAV_ITEM.to} className={navLinkClass}>
            {({ isActive }) => (
              <span className="flex items-center gap-2.5">
                <NavIcon
                  id={SETTINGS_NAV_ITEM.id}
                  className={cn(
                    "h-[18px] w-[18px] shrink-0",
                    isActive ? "opacity-100" : "opacity-75 group-hover:opacity-100",
                  )}
                />
                <span>{SETTINGS_NAV_ITEM.label}</span>
              </span>
            )}
          </NavLink>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-200">{progressLabel}</span>
            <span className="tabular-nums text-slate-400">{progressValueText}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#3b82f6] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}

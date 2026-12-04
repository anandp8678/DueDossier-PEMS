import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { useAuthSession } from "@/features/auth/useAuth";
import { useReminders } from "@/features/communications/useCommunications";
import { useWorkspaceHome } from "@/features/workspace/useWorkspace";
import { MobileBottomNav } from "./MobileBottomNav";
import { SidebarNav } from "./SidebarNav";
import { TopBar } from "./TopBar";
import { DEFAULT_STAGE_FLAGS, type NavIconId } from "./navigation";

export function AppShell({ children }: { children?: ReactNode }) {
  const auth = useAuthSession();
  const home = useWorkspaceHome();

  const capabilities = home.data?.capabilities ?? DEFAULT_STAGE_FLAGS;
  const businessName = home.data?.business.name ?? auth.data?.business.name ?? "DueDossier";
  const enterpriseType =
    home.data?.business.enterprise_type ?? auth.data?.business.enterprise_type ?? "micro";

  const reminders = useReminders({ status: "open" }, Boolean(capabilities.communications));
  const dueFollowUpsCount = reminders.data
    ? reminders.data.overdue_count + reminders.data.due_today_count
    : 0;

  const navBadges: Partial<Record<NavIconId, number>> = {
    overdue: home.data?.dashboard?.overdue_items.length ?? 0,
    customers: home.data?.onboarding.customer_count ?? 0,
    transactions: home.data?.onboarding.transaction_count ?? 0,
  };

  return (
    <div className="dd-ambient-bg min-h-screen p-2.5 text-ink sm:p-4 lg:p-5">
      <div className="mx-auto flex w-full max-w-[1440px] items-start gap-4 lg:gap-5">
        <SidebarNav
          capabilities={capabilities}
          businessName={businessName}
          enterpriseType={enterpriseType}
          onboarding={home.data?.onboarding}
          badges={navBadges}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <TopBar
            capabilities={capabilities}
            businessName={businessName}
            enterpriseType={enterpriseType}
            dueFollowUpsCount={dueFollowUpsCount}
          />

          <main className="dd-canvas-frosted min-h-[calc(100vh-7.5rem)] w-full rounded-3xl p-4 pb-24 text-ink sm:p-6 lg:p-7 md:pb-8">
            {children ?? <Outlet />}
          </main>
        </div>
      </div>

      <MobileBottomNav
        capabilities={capabilities}
        businessName={businessName}
        ownerEmail={auth.data?.user.email}
      />
    </div>
  );
}

import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { useAuthSession } from "@/features/auth/useAuth";
import { useWorkspaceHome } from "@/features/workspace/useWorkspace";
import { MobileBottomNav } from "./MobileBottomNav";
import { SidebarNav } from "./SidebarNav";
import { TopBar } from "./TopBar";
import { DEFAULT_STAGE_FLAGS } from "./navigation";

export function AppShell({ children }: { children?: ReactNode }) {
  const auth = useAuthSession();
  const home = useWorkspaceHome();

  const capabilities = home.data?.capabilities ?? DEFAULT_STAGE_FLAGS;
  const businessName = home.data?.business.name ?? auth.data?.business.name ?? "DueDossier";
  const enterpriseType =
    home.data?.business.enterprise_type ?? auth.data?.business.enterprise_type ?? "micro";

  return (
    <div className="flex min-h-screen bg-surface text-ink">
      <SidebarNav capabilities={capabilities} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          capabilities={capabilities}
          businessName={businessName}
          enterpriseType={enterpriseType}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-10">
          {children ?? <Outlet />}
        </main>
      </div>

      <MobileBottomNav
        capabilities={capabilities}
        businessName={businessName}
        ownerEmail={auth.data?.user.email}
      />
    </div>
  );
}

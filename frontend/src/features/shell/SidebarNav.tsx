import { Link, NavLink } from "react-router-dom";
import { NavIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  SETTINGS_NAV_ITEM,
  type StageFlags,
  getVisiblePrimaryNavItems,
} from "./navigation";

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return cn(
    "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
    isActive
      ? "bg-brand/10 text-brand font-semibold"
      : "text-ink hover:bg-slate-100",
  );
}

export function SidebarNav({ capabilities }: { capabilities: StageFlags }) {
  const primaryItems = getVisiblePrimaryNavItems(capabilities);

  return (
    <aside
      aria-label="Primary sidebar"
      className="hidden md:flex md:w-60 md:shrink-0 md:flex-col border-r border-slate-200 bg-white"
    >
      <div className="flex h-16 items-center border-b border-slate-200 px-5">
        <Link to="/home" className="text-xl font-bold tracking-tight text-brand">
          DueDossier
        </Link>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {primaryItems.map((item) => (
          <NavLink key={item.id} to={item.to} className={navLinkClass}>
            <NavIcon id={item.id} className="h-5 w-5 shrink-0 opacity-85" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-100 px-3 py-3">
        <NavLink to={SETTINGS_NAV_ITEM.to} className={navLinkClass}>
          <NavIcon id={SETTINGS_NAV_ITEM.id} className="h-5 w-5 shrink-0 opacity-85" />
          <span>{SETTINGS_NAV_ITEM.label}</span>
        </NavLink>
      </div>
    </aside>
  );
}

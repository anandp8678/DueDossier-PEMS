import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { MoreIcon, NavIcon, PlusIcon } from "@/components/ui/icons";
import { useLogout } from "@/features/auth/useAuth";
import { cn } from "@/lib/cn";
import {
  QUICK_ADD_ACTIONS,
  type StageFlags,
  getMobileBarItems,
  getMobileMoreNavItems,
  isStageEnabled,
} from "./navigation";

export function MobileBottomNav({
  capabilities,
  businessName,
  ownerEmail,
}: {
  capabilities: StageFlags;
  businessName: string;
  ownerEmail?: string;
}) {
  const navigate = useNavigate();
  const logout = useLogout();
  const [sheet, setSheet] = useState<"add" | "more" | null>(null);

  useEffect(() => {
    if (!sheet) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSheet(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [sheet]);

  const slots = getMobileBarItems(capabilities);
  const moreItems = getMobileMoreNavItems(capabilities);

  async function handleLogout() {
    setSheet(null);
    await logout.mutateAsync();
    navigate("/login", { replace: true });
  }

  return (
    <>
      {sheet && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            aria-hidden="true"
            onClick={() => setSheet(null)}
            className="fixed inset-0 bg-[#09132b]/65 backdrop-blur-xs"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "add" ? "Quick add actions" : "More navigation"}
            className="fixed inset-x-0 bottom-16 z-50 max-h-[70vh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#0e1936]/98 p-4 text-slate-100 shadow-2xl backdrop-blur-xl"
          >
            {sheet === "add" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-1">
                  <h2 className="text-base font-semibold text-white">Quick add</h2>
                  <button
                    type="button"
                    onClick={() => setSheet(null)}
                    className="rounded-lg px-2.5 py-1 text-sm text-slate-300 hover:bg-white/10"
                  >
                    Close
                  </button>
                </div>
                {QUICK_ADD_ACTIONS.map((action) => {
                  const enabled = isStageEnabled(capabilities, action.stage);
                  if (!enabled) {
                    return (
                      <div
                        key={action.id}
                        className="flex items-center justify-between rounded-xl border border-white/8 bg-white/5 px-3.5 py-2.5 text-sm opacity-75"
                      >
                        <div>
                          <p className="font-medium text-slate-200">{action.label}</p>
                          <p className="text-xs text-slate-400">{action.description}</p>
                        </div>
                        {action.upcomingLabel && (
                          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-slate-300">
                            {action.upcomingLabel}
                          </span>
                        )}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        navigate(action.to);
                      }}
                      className="block w-full rounded-xl border border-white/12 bg-white/8 px-3.5 py-2.5 text-left hover:bg-white/15"
                    >
                      <p className="text-sm font-medium text-white">{action.label}</p>
                      <p className="text-xs text-slate-300">{action.description}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between border-b border-white/10 pb-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-white">{businessName}</p>
                    {ownerEmail && <p className="truncate text-xs text-slate-400">{ownerEmail}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheet(null)}
                    className="rounded-lg px-2.5 py-1 text-sm text-slate-300 hover:bg-white/10"
                  >
                    Close
                  </button>
                </div>

                {moreItems.length > 0 && (
                  <nav aria-label="Additional areas" className="space-y-1">
                    {moreItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSheet(null);
                          navigate(item.to);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-100 hover:bg-white/10"
                      >
                        <NavIcon id={item.id} className="h-5 w-5 text-blue-300" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </nav>
                )}

                <div className="space-y-1 border-t border-white/10 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSheet(null);
                      navigate("/status");
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm text-slate-200 hover:bg-white/10"
                  >
                    System status
                  </button>
                  <button
                    type="button"
                    disabled={logout.isPending}
                    onClick={handleLogout}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                  >
                    {logout.isPending ? "Logging out…" : "Log out"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/12 bg-[#0e1936]/95 text-slate-300 backdrop-blur-xl md:hidden"
      >
        <div className="flex h-16 items-center justify-around px-1">
          {slots.map((slot) => {
            if (slot.kind === "action") {
              const active = sheet === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  aria-expanded={active}
                  onClick={() => setSheet((prev) => (prev === slot.id ? null : slot.id))}
                  className={cn(
                    "flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-medium",
                    active ? "text-blue-300 font-semibold" : "text-slate-400 hover:text-white",
                  )}
                >
                  {slot.id === "add" ? (
                    <PlusIcon className="h-5 w-5" />
                  ) : (
                    <MoreIcon className="h-5 w-5" />
                  )}
                  <span>{slot.label}</span>
                </button>
              );
            }

            return (
              <NavLink
                key={slot.id}
                to={slot.to}
                onClick={() => setSheet(null)}
                className={({ isActive }) =>
                  cn(
                    "flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-medium",
                    isActive ? "text-blue-300 font-semibold" : "text-slate-400 hover:text-white",
                  )
                }
              >
                <NavIcon id={slot.id} className="h-5 w-5" />
                <span>{slot.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </>
  );
}

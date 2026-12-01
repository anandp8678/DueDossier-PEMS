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
            className="fixed inset-0 bg-ink/30"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "add" ? "Quick add actions" : "More navigation"}
            className="fixed inset-x-0 bottom-16 z-50 max-h-[70vh] overflow-y-auto rounded-t-xl border-t border-slate-200 bg-white p-4 shadow-xl"
          >
            {sheet === "add" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-1">
                  <h2 className="text-base font-semibold text-ink">Quick add</h2>
                  <button
                    type="button"
                    onClick={() => setSheet(null)}
                    className="rounded px-2 py-1 text-sm text-muted hover:bg-slate-100"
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
                        className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm opacity-75"
                      >
                        <div>
                          <p className="font-medium text-ink">{action.label}</p>
                          <p className="text-xs text-muted">{action.description}</p>
                        </div>
                        {action.upcomingLabel && (
                          <span className="rounded bg-white px-2 py-0.5 text-xs font-medium text-muted">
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
                      className="block w-full rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-left hover:bg-slate-50"
                    >
                      <p className="text-sm font-medium text-ink">{action.label}</p>
                      <p className="text-xs text-muted">{action.description}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-ink">{businessName}</p>
                    {ownerEmail && <p className="truncate text-xs text-muted">{ownerEmail}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheet(null)}
                    className="rounded px-2 py-1 text-sm text-muted hover:bg-slate-100"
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
                        className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-slate-50"
                      >
                        <NavIcon id={item.id} className="h-5 w-5 text-muted" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </nav>
                )}

                <div className="space-y-1 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSheet(null);
                      navigate("/status");
                    }}
                    className="block w-full rounded-md px-3 py-2.5 text-left text-sm text-ink hover:bg-slate-50"
                  >
                    System status
                  </button>
                  <button
                    type="button"
                    disabled={logout.isPending}
                    onClick={handleLogout}
                    className="block w-full rounded-md px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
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
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white md:hidden"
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
                    "flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 text-xs font-medium",
                    active ? "text-brand font-semibold" : "text-muted hover:text-ink",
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
                    "flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 text-xs font-medium",
                    isActive ? "text-brand font-semibold" : "text-muted hover:text-ink",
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

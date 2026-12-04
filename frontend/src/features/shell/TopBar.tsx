import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BellIcon, ClockIcon, PlusIcon, SearchIcon } from "@/components/ui/icons";
import { useAuthSession, useLogout } from "@/features/auth/useAuth";
import { useWorkspaceSearch } from "@/features/workspace/useWorkspace";
import {
  QUICK_ADD_ACTIONS,
  type StageFlags,
  getBusinessInitials,
  isStageEnabled,
} from "./navigation";

export function TopBar({
  capabilities,
  businessName,
  enterpriseType,
  dueFollowUpsCount = 0,
}: {
  capabilities: StageFlags;
  businessName: string;
  enterpriseType: string;
  dueFollowUpsCount?: number;
}) {
  const navigate = useNavigate();
  const auth = useAuthSession();
  const logout = useLogout();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (addRef.current && !addRef.current.contains(target)) setAddOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setAddOpen(false);
        setProfileOpen(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const searchQuery = useWorkspaceSearch(debouncedQuery, searchOpen);
  const trimmed = query.trim();
  const initials = getBusinessInitials(businessName);

  async function handleLogout() {
    setProfileOpen(false);
    await logout.mutateAsync();
    navigate("/login", { replace: true });
  }

  return (
    <header className="dd-glass-dark sticky top-2 z-20 flex shrink-0 items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-white sm:top-3 sm:px-4 lg:top-4">
      <div className="flex items-center gap-2.5 md:hidden">
        <Link
          to="/home"
          className="flex items-center gap-2 text-base font-bold tracking-tight text-white"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-xs font-bold text-white"
          >
            D
          </span>
          <span>DueDossier</span>
        </Link>
      </div>

      <div ref={searchRef} className="relative flex-1 max-w-2xl">
        <label htmlFor="workspace-search" className="sr-only">
          Search customers, invoices, or settings
        </label>
        <div className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-300" />
          <input
            ref={searchInputRef}
            id="workspace-search"
            type="search"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search customers, invoices…"
            className="w-full rounded-full border border-white/12 bg-white/8 py-2 pr-16 pl-10 text-sm text-white placeholder:text-slate-300/75 transition focus:border-blue-400/60 focus:bg-white/12 focus:outline-none"
          />
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute right-3 hidden rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 sm:inline-block"
          >
            ⌘K
          </kbd>
        </div>

        {searchOpen && trimmed.length >= 2 && (
          <div
            role="region"
            aria-label="Search results"
            className="absolute left-0 right-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-white/80 bg-white/96 py-2 text-ink shadow-2xl backdrop-blur-xl"
          >
            {searchQuery.isPending && (
              <p className="px-4 py-2 text-sm text-muted">Searching…</p>
            )}
            {searchQuery.isError && (
              <p className="px-4 py-2 text-sm text-red-700">
                Could not search right now. Try again.
              </p>
            )}
            {searchQuery.data && searchQuery.data.items.length === 0 && (
              <div className="px-4 py-2 text-sm text-muted">
                <p>No matches for &ldquo;{trimmed}&rdquo;.</p>
                {!capabilities.parties && (
                  <p className="mt-1 text-xs">
                    Customer and invoice search unlocks with Stages 3–4.
                  </p>
                )}
              </div>
            )}
            {searchQuery.data &&
              searchQuery.data.items.map((hit, idx) => (
                <button
                  key={`${hit.kind}-${hit.path}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setQuery("");
                    navigate(hit.path);
                  }}
                  className="block w-full px-4 py-2 text-left hover:bg-blue-50/80 focus:bg-blue-50/80 focus:outline-none"
                >
                  <p className="text-sm font-medium text-ink">{hit.title}</p>
                  <p className="text-xs text-muted">{hit.subtitle}</p>
                </button>
              ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Link
          to="/status"
          aria-label="System status"
          title="System status"
          className="hidden h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/8 text-slate-200 transition hover:bg-white/15 hover:text-white sm:inline-flex"
        >
          <ClockIcon className="h-4 w-4" />
        </Link>

        {capabilities.communications && (
          <Link
            to="/follow-ups"
            aria-label="Follow-up reminders"
            title="Follow-ups"
            className="relative hidden h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/8 text-slate-200 transition hover:bg-white/15 hover:text-white sm:inline-flex"
          >
            <BellIcon className="h-4 w-4" />
            {dueFollowUpsCount > 0 && (
              <span
                aria-label={`${dueFollowUpsCount} due follow-ups`}
                className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950"
              >
                {dueFollowUpsCount}
              </span>
            )}
          </Link>
        )}

        <div ref={addRef} className="relative hidden sm:block">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={addOpen}
            onClick={() => {
              setAddOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2962ff] to-[#4b83ff] px-3.5 text-sm font-medium text-white shadow-[0_6px_16px_rgba(41,98,255,0.45)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <PlusIcon className="h-4 w-4" />
            <span>Add</span>
          </button>

          {addOpen && (
            <div
              role="menu"
              aria-label="Quick add actions"
              className="absolute right-0 z-30 mt-2 w-68 rounded-2xl border border-white/80 bg-white/96 py-2 text-ink shadow-2xl backdrop-blur-xl"
            >
              {QUICK_ADD_ACTIONS.map((action) => {
                const enabled = isStageEnabled(capabilities, action.stage);
                if (!enabled) {
                  return (
                    <div
                      key={action.id}
                      role="menuitem"
                      aria-disabled="true"
                      className="flex items-center justify-between gap-2 px-4 py-2 text-sm text-muted opacity-75"
                    >
                      <div>
                        <p className="font-medium text-ink/70">{action.label}</p>
                        <p className="text-xs text-muted">{action.description}</p>
                      </div>
                      {action.upcomingLabel && (
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-muted">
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
                    role="menuitem"
                    onClick={() => {
                      setAddOpen(false);
                      navigate(action.to);
                    }}
                    className="block w-full px-4 py-2 text-left text-sm hover:bg-blue-50/80 focus:bg-blue-50/80 focus:outline-none"
                  >
                    <p className="font-medium text-ink">{action.label}</p>
                    <p className="text-xs text-muted">{action.description}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div ref={profileRef} className="relative">
          <button
            type="button"
            aria-label="Account menu"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setAddOpen(false);
            }}
            className="inline-flex items-center gap-2 rounded-full border border-white/14 bg-white/8 p-1 pr-1 lg:pr-3 text-sm font-medium text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#fde68a] to-[#f59e0b] text-xs font-bold text-[#0b142c]"
            >
              {initials}
            </span>
            <span className="hidden max-w-[140px] truncate text-xs text-slate-200 lg:inline">
              {businessName}
            </span>
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Account options"
              className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-white/80 bg-white/96 py-2 text-ink shadow-2xl backdrop-blur-xl"
            >
              <div className="border-b border-slate-100 px-4 py-2.5">
                <p className="truncate text-sm font-semibold text-ink">{businessName}</p>
                <p className="text-xs capitalize text-muted">{enterpriseType} enterprise</p>
                {auth.data?.user.email && (
                  <p className="mt-1 truncate text-xs text-muted">{auth.data.user.email}</p>
                )}
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate("/settings");
                  }}
                  className="block w-full px-4 py-2 text-left text-sm text-ink hover:bg-blue-50/80"
                >
                  Business profile & Settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate("/status");
                  }}
                  className="block w-full px-4 py-2 text-left text-sm text-ink hover:bg-blue-50/80"
                >
                  System status
                </button>
              </div>

              <div className="border-t border-slate-100 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  disabled={logout.isPending}
                  onClick={handleLogout}
                  className="block w-full px-4 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {logout.isPending ? "Logging out…" : "Log out"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

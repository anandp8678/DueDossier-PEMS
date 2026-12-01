import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PlusIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { useAuthSession, useLogout } from "@/features/auth/useAuth";
import { useWorkspaceSearch } from "@/features/workspace/useWorkspace";
import {
  QUICK_ADD_ACTIONS,
  type StageFlags,
  isStageEnabled,
} from "./navigation";

export function TopBar({
  capabilities,
  businessName,
  enterpriseType,
}: {
  capabilities: StageFlags;
  businessName: string;
  enterpriseType: string;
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

  async function handleLogout() {
    setProfileOpen(false);
    await logout.mutateAsync();
    navigate("/login", { replace: true });
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3 md:hidden">
        <Link to="/home" className="text-lg font-bold tracking-tight text-brand">
          DueDossier
        </Link>
      </div>

      <div ref={searchRef} className="relative flex-1 max-w-md">
        <label htmlFor="workspace-search" className="sr-only">
          Search customers, invoices, or settings
        </label>
        <div className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
          <input
            id="workspace-search"
            type="search"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search customers, invoices…"
            className="w-full rounded-md border border-slate-300 bg-surface py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted focus:border-brand focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </div>

        {searchOpen && trimmed.length >= 2 && (
          <div
            role="region"
            aria-label="Search results"
            className="absolute left-0 right-0 z-30 mt-1.5 max-h-80 overflow-y-auto rounded-md border border-slate-200 bg-white py-1.5 shadow-lg"
          >
            {searchQuery.isPending && (
              <p className="px-3.5 py-2 text-sm text-muted">Searching…</p>
            )}
            {searchQuery.isError && (
              <p className="px-3.5 py-2 text-sm text-red-700">
                Could not search right now. Try again.
              </p>
            )}
            {searchQuery.data && searchQuery.data.items.length === 0 && (
              <div className="px-3.5 py-2 text-sm text-muted">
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
                  className="block w-full px-3.5 py-2 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                >
                  <p className="text-sm font-medium text-ink">{hit.title}</p>
                  <p className="text-xs text-muted">{hit.subtitle}</p>
                </button>
              ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div ref={addRef} className="relative hidden sm:block">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={addOpen}
            onClick={() => {
              setAddOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-brand/30 bg-brand/5 px-3 py-2 text-sm font-medium text-brand hover:bg-brand/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <PlusIcon className="h-4 w-4" />
            <span>Add</span>
          </button>

          {addOpen && (
            <div
              role="menu"
              aria-label="Quick add actions"
              className="absolute right-0 z-30 mt-1.5 w-64 rounded-md border border-slate-200 bg-white py-1.5 shadow-lg"
            >
              {QUICK_ADD_ACTIONS.map((action) => {
                const enabled = isStageEnabled(capabilities, action.stage);
                if (!enabled) {
                  return (
                    <div
                      key={action.id}
                      role="menuitem"
                      aria-disabled="true"
                      className="flex items-center justify-between gap-2 px-3.5 py-2 text-sm text-muted opacity-75"
                    >
                      <div>
                        <p className="font-medium text-ink/70">{action.label}</p>
                        <p className="text-xs text-muted">{action.description}</p>
                      </div>
                      {action.upcomingLabel && (
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-muted">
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
                    className="block w-full px-3.5 py-2 text-left text-sm hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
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
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-ink hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <UserIcon className="h-4 w-4 text-muted" />
            <span className="hidden max-w-[160px] truncate lg:inline">{businessName}</span>
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Account options"
              className="absolute right-0 z-30 mt-1.5 w-64 rounded-md border border-slate-200 bg-white py-2 shadow-lg"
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
                  className="block w-full px-4 py-2 text-left text-sm text-ink hover:bg-slate-50"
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
                  className="block w-full px-4 py-2 text-left text-sm text-ink hover:bg-slate-50"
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

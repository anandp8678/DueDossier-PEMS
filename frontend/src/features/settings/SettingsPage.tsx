import { Link } from "react-router-dom";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { BusinessProfilePage } from "@/features/business/BusinessProfilePage";

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English", status: "Active", available: true },
  { code: "hi", label: "हिन्दी (Hindi)", status: "Planned (Reports)", available: false },
  { code: "ml", label: "മലയാളം (Malayalam)", status: "Planned (Reports)", available: false },
] as const;

export function SettingsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Settings"
        description="Manage your private business details, planned report languages, and immutable action diary."
      />

      <BusinessProfilePage />

      <div id="language-settings">
        <Card>
          <CardHeader
            title="Language & system"
            subtitle="Language options are planned mainly for printed reports and payment notices in later stages."
          />
          <CardBody className="space-y-5">
            <fieldset className="space-y-2.5">
              <legend className="text-sm font-medium text-ink">Display and report language</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {LANGUAGE_OPTIONS.map((lang) => (
                  <label
                    key={lang.code}
                    className={
                      lang.available
                        ? "flex items-center justify-between gap-2 rounded-xl border border-brand/40 bg-blue-50/70 px-3.5 py-3 text-sm shadow-xs"
                        : "flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/55 px-3.5 py-3 text-sm opacity-75"
                    }
                  >
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <input
                        type="radio"
                        name="workspace-language"
                        value={lang.code}
                        checked={lang.available}
                        disabled={!lang.available}
                        readOnly
                      />
                      <span>{lang.label}</span>
                    </span>
                    <span className="text-xs font-medium text-muted">{lang.status}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
              <span className="text-muted">
                Verify database connectivity and migration state anytime.
              </span>
              <Link to="/status" className="font-medium text-brand hover:underline">
                View system status
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

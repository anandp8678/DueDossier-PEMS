import { type ReactNode, useEffect, useId } from "react";

/** Centered dialog that closes on Escape. Renders nothing while closed. */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09132b]/55 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`max-h-[92vh] w-full ${wide ? "max-w-3xl" : "max-w-xl"} overflow-y-auto rounded-2xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur-xl`}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200/70 pb-3">
          <div>
            <h2 id={headingId} className="text-lg font-semibold text-ink">
              {title}
            </h2>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm text-muted hover:bg-slate-100"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

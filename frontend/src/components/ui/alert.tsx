import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type AlertVariant = "error" | "warning" | "success" | "info";

const alertStyles: Record<AlertVariant, string> = {
  error: "border-red-200/90 bg-red-50/95 text-red-900",
  warning: "border-amber-300/90 bg-amber-50/95 text-amber-950",
  success: "border-emerald-200/90 bg-emerald-50/95 text-emerald-900",
  info: "border-slate-200/90 bg-white/80 text-ink",
};

export function Alert({
  variant = "info",
  className,
  children,
}: {
  variant?: AlertVariant;
  className?: string;
  children: ReactNode;
}) {
  const role = variant === "error" || variant === "warning" ? "alert" : "status";
  return (
    <div
      role={role}
      className={cn(
        "rounded-xl border px-4 py-3 text-sm backdrop-blur-xs",
        alertStyles[variant],
        className,
      )}
    >
      {children}
    </div>
  );
}

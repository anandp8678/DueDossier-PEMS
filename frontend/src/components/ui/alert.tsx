import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type AlertVariant = "error" | "warning" | "success" | "info";

const alertStyles: Record<AlertVariant, string> = {
  error: "border-red-200 bg-red-50 text-red-900",
  warning: "border-amber-300 bg-amber-50 text-amber-950",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  info: "border-slate-200 bg-slate-50 text-ink",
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
      className={cn("rounded-md border px-3.5 py-2.5 text-sm", alertStyles[variant], className)}
    >
      {children}
    </div>
  );
}

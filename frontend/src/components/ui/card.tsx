import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type CardVariant = "light" | "dark";

const cardStyles: Record<CardVariant, string> = {
  light:
    "rounded-2xl border border-white/80 bg-white/85 backdrop-blur-md shadow-[0_8px_28px_rgba(15,23,42,0.06)]",
  dark:
    "rounded-2xl border border-white/10 bg-gradient-to-b from-[#132248]/95 to-[#0c1733]/98 text-white shadow-[0_18px_40px_rgba(6,13,34,0.38)]",
};

export function Card({
  variant = "light",
  className,
  children,
}: {
  variant?: CardVariant;
  className?: string;
  children: ReactNode;
}) {
  return <section className={cn(cardStyles[variant], className)}>{children}</section>;
}

export function CardHeader({
  title,
  subtitle,
  meta,
  className,
}: {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/60 px-5 py-4 sm:px-6",
        className,
      )}
    >
      <div className="space-y-0.5">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {meta && <div className="text-sm text-muted">{meta}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("p-5 sm:p-6", className)}>{children}</div>;
}

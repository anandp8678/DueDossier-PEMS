import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function PageHeader({
  eyebrow,
  title,
  description,
  primaryAction,
  titleClassName,
}: {
  eyebrow?: ReactNode;
  title: string;
  description?: string;
  primaryAction?: ReactNode;
  titleClassName?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        {eyebrow && (
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">{eyebrow}</div>
        )}
        <h1 className={cn("text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]", titleClassName)}>
          {title}
        </h1>
        {description && <p className="text-sm text-muted sm:text-base">{description}</p>}
      </div>
      {primaryAction && <div className="shrink-0">{primaryAction}</div>}
    </div>
  );
}

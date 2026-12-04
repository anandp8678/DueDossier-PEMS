import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "dark" | "ghost";

const styles: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-[#2563eb] to-[#3b82f6] text-white shadow-[0_6px_16px_rgba(37,99,235,0.28)] hover:from-[#1d4ed8] hover:to-[#2563eb]",
  secondary:
    "border border-slate-200/90 bg-white/90 text-ink shadow-xs hover:bg-white",
  dark:
    "border border-white/15 bg-white/10 text-white hover:bg-white/20",
  ghost:
    "text-muted hover:bg-slate-900/5 hover:text-ink",
};

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}

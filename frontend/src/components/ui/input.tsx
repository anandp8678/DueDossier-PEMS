import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

export function Field({ id, label, hint, error, required, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
        {required && (
          <span className="ml-1 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextInput({
  id,
  className,
  hasError,
  describedBy,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean; describedBy?: string }) {
  return (
    <input
      id={id}
      aria-invalid={hasError || undefined}
      aria-describedby={describedBy}
      className={cn(
        "w-full rounded-xl border bg-white/95 px-3.5 py-2 text-sm text-ink shadow-xs transition",
        "focus:border-brand focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
        hasError ? "border-red-500" : "border-slate-200/90",
        className,
      )}
      {...props}
    />
  );
}

export function SelectInput({
  id,
  className,
  hasError,
  describedBy,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean; describedBy?: string }) {
  return (
    <select
      id={id}
      aria-invalid={hasError || undefined}
      aria-describedby={describedBy}
      className={cn(
        "w-full rounded-xl border bg-white/95 px-3.5 py-2 text-sm text-ink shadow-xs transition",
        "focus:border-brand focus:bg-white focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
        hasError ? "border-red-500" : "border-slate-200/90",
        className,
      )}
      {...props}
    />
  );
}

import { Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

export interface RouteSuspenseFallbackProps {
  variant?: "clinical" | "auth";
  label?: string;
}

/**
 * Accessible Dark-Field Obsidian fallback rendered while a route-level chunk
 * loads via React.lazy. Reserves vertical space to prevent layout jumps and
 * avoids displaying simulated clinical metrics.
 */
export function RouteSuspenseFallback({
  variant = "clinical",
  label = "Cargando módulo...",
}: RouteSuspenseFallbackProps) {
  const containerClass =
    variant === "auth"
      ? "w-full max-w-md min-h-[280px] rounded-xl border border-[#27272a] bg-[#121215]/70 px-6 py-10 flex flex-col items-center justify-center gap-3 text-center"
      : "w-full min-h-[360px] rounded-xl border border-[#27272a] bg-[#121215]/60 px-6 py-12 flex flex-col items-center justify-center gap-3 text-center";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={containerClass}
    >
      <div className="h-10 w-10 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center">
        <Loader2 className="h-5 w-5 text-[#a78bfa] animate-spin" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-[#fafafa]">{label}</p>
        <p className="text-xs text-[#8b8b94] font-mono">
          Preparando interfaz segura...
        </p>
      </div>
    </div>
  );
}

export interface RouteSuspenseProps {
  children: ReactNode;
  variant?: "clinical" | "auth";
  label?: string;
}

/**
 * Wraps lazy-loaded route pages in a shared Dark-Field Suspense boundary.
 */
export function RouteSuspense({
  children,
  variant = "clinical",
  label,
}: RouteSuspenseProps) {
  return (
    <Suspense fallback={<RouteSuspenseFallback variant={variant} label={label} />}>
      {children}
    </Suspense>
  );
}

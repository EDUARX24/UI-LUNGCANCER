import type { ReactNode } from "react";
import { AlertCircle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AIModelStatus, AIModelVersionStatus } from "../types";
import {
  AI_MODEL_STATUS_LABELS,
  AI_VERSION_STATUS_LABELS,
  formatAIModelErrorMessage,
} from "../utils/aiModels.utils";

export function ModelStatusBadge({ status }: { status: AIModelStatus | AIModelVersionStatus }) {
  const labels = { ...AI_MODEL_STATUS_LABELS, ...AI_VERSION_STATUS_LABELS };
  const variant =
    status === "available" || status === "active"
      ? "success"
      : status === "retired"
      ? "secondary"
      : "clinical";
  return (
    <Badge
      variant={variant}
      className={
        status === "registered" ? "bg-amber-950/50 text-amber-300 border-amber-800/60" : ""
      }
    >
      <span aria-hidden="true" className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
      {labels[status]}
    </Badge>
  );
}

export function RegistryLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 py-10 text-sm text-[#a1a1aa]"
    >
      <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-[#a78bfa]" />
      {label}
    </div>
  );
}

export function RegistryError({
  error,
  retry,
  label = "Reintentar",
}: {
  error: unknown;
  retry: () => void;
  label?: string;
}) {
  return (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" className="h-4 w-4" />
      <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span>{formatAIModelErrorMessage(error)}</span>
        <Button variant="outline" size="sm" onClick={retry} className="self-start gap-2">
          <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" /> {label}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export function RegistryBackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 text-xs text-[#c4b5fd] hover:underline self-start rounded"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" /> {children}
    </Link>
  );
}

export function RegistryFields({
  fields,
}: {
  fields: ReadonlyArray<readonly [string, ReactNode]>;
}) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-[#a1a1aa]">{label}</dt>
          <dd className="mt-1 text-sm text-[#fafafa] break-words">{value ?? "No informado"}</dd>
        </div>
      ))}
    </dl>
  );
}

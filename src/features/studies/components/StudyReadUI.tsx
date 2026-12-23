import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { extractApiError } from "@/lib/api/errors";
import type { IngestionStatus, StudyStatus } from "../types";
import { StudyScopeError } from "../hooks/useStudies";

export function StudyStatusBadge({ status }: { status: StudyStatus }) {
  return (
    <Badge variant={status === "active" ? "success" : "secondary"}>
      {status === "active" ? "Activo" : "Archivado"}
    </Badge>
  );
}

const ingestionLabels: Record<IngestionStatus, string> = {
  registered: "Registrada",
  uploading: "En carga",
  verified: "Verificada",
  failed: "Fallida",
};

export function IngestionStatusBadge({ status }: { status: IngestionStatus }) {
  return (
    <Badge variant={status === "verified" ? "success" : status === "failed" ? "destructive" : "secondary"}>
      {ingestionLabels[status]}
    </Badge>
  );
}

export function StudyLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-[#a1a1aa]">
      <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}

export function StudyReadError({ error, retry, label }: { error: unknown; retry: () => void; label: string }) {
  const { status, code } = extractApiError(error);
  let message = "No se pudo completar la consulta. Inténtalo nuevamente.";
  if (status === 401) message = "Tu sesión ha expirado. Vuelve a iniciar sesión.";
  else if (status === 403) message = "No tienes autorización para consultar este recurso.";
  else if (status === 404 || error instanceof StudyScopeError) message = "El recurso no está disponible para tu cuenta.";
  else if (code === "ERR_NETWORK") message = "No se pudo conectar con el servidor médico.";
  return (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button type="button" variant="outline" size="sm" onClick={retry}>{label}</Button>
      </AlertDescription>
    </Alert>
  );
}

export function StudyAccessDenied() {
  return (
    <Alert variant="destructive">
      <AlertDescription>Acceso restringido. Se requiere el rol RADIOLOGIST y permiso de lectura de estudios.</AlertDescription>
    </Alert>
  );
}

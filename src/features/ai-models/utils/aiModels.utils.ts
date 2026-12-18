import { extractApiError } from "@/lib/api/errors";
import type { AIModel, AIModelStatus, AIModelVersion, AIModelVersionStatus } from "../types";

export type AIModelReadPermission =
  | "ai_models:read"
  | "ai_models:read_default"
  | "ai_models:manage";
export const AI_MODEL_VERSION_TRANSITIONS = {
  registered: ["verified", "retired"],
  verified: ["available", "retired"],
  available: ["verified", "retired"],
  retired: [],
} as const;

export function canVerifyAIModelVersion(version: {
  status: AIModelVersionStatus;
}): boolean {
  return version.status === "registered" || version.status === "verified";
}

type VersionVerificationEvidence = {
  status: AIModelVersionStatus;
  preprocessing_pipeline?: string;
  verification_status: string;
  verified_at: string | null;
  verification_summary: { storage_verified?: boolean; runtime_verified?: boolean; configuration_sha256?: string | null; runtime_configuration_sha256?: string | null } | null;
  artifacts: { artifact_role: string; is_primary: boolean; verified_at: string | null }[];
};

function hasRuntimeVerifiedCheckpoint(version: VersionVerificationEvidence): boolean {
  const summary = version.verification_summary;
  const digest = summary?.configuration_sha256;
  const validManifest = version.preprocessing_pipeline === "unet2d_ct_windowed_v2"
    ? Boolean(digest && /^[0-9a-f]{64}$/.test(digest) && summary?.runtime_configuration_sha256 === digest)
    : !digest;
  const checkpoints = version.artifacts.filter(
    (artifact) => artifact.artifact_role === "checkpoint" && artifact.is_primary
  );
  return validManifest && version.verification_status === "runtime_verified" &&
    version.verified_at !== null &&
    version.verification_summary?.storage_verified === true &&
    version.verification_summary?.runtime_verified === true &&
    checkpoints.length === 1 && checkpoints[0].verified_at !== null;
}

export function canActivateAIModelVersion(version: VersionVerificationEvidence): boolean {
  return version.status === "verified" && hasRuntimeVerifiedCheckpoint(version);
}

export function canSelectAIDefaultVersion(model: AIModel, version: AIModelVersion): boolean {
  return model.status === "active" &&
    model.task_type === "lung_nodule_segmentation" &&
    version.model_id === model.id &&
    version.status === "available" &&
    hasRuntimeVerifiedCheckpoint(version);
}

export function getAIModelVersionTransitions(status: AIModelVersionStatus): AIModelVersionStatus[] {
  return [...AI_MODEL_VERSION_TRANSITIONS[status]];
}

export function canRetireAIModelVersion(
  versionId: string,
  defaultVersionId: string | null
): boolean {
  return versionId !== defaultVersionId;
}

interface AIModelAuthSubject {
  roles?: string[];
  permissions?: string[];
}

/**
 * /auth/me currently provides roles. Explicit permissions, when available,
 * must also match. The API always verifies both roles and permissions.
 */
export function hasAIModelPermission(
  user: AIModelAuthSubject | null | undefined,
  permission: AIModelReadPermission
): boolean {
  const allowedRoles =
    permission === "ai_models:read_default" ? ["ADMIN", "RADIOLOGIST"] : ["ADMIN"];
  return Boolean(
    user &&
      allowedRoles.some((role) => user.roles?.includes(role)) &&
      (!Array.isArray(user.permissions) || user.permissions.includes(permission))
  );
}

export function canManageAIModels(user: AIModelAuthSubject | null | undefined): boolean {
  return Boolean(
    user?.roles?.includes("ADMIN") &&
    (!Array.isArray(user.permissions) || user.permissions.includes("ai_models:manage"))
  );
}

export function canAccessAIModelRegistry(user: AIModelAuthSubject | null | undefined): boolean {
  return canManageAIModels(user) && hasAIModelPermission(user, "ai_models:read");
}

export function formatAIModelErrorMessage(
  error: unknown,
  fallbackMessage = "No se pudo consultar el registro de modelos de IA."
): string {
  const parsed = extractApiError(error, fallbackMessage);
  switch (parsed.status) {
    case 401:
      return "Tu sesión ha expirado. Inicia sesión nuevamente.";
    case 403:
      return "No tienes permisos suficientes para consultar el registro de modelos de IA.";
    case 404:
      return "No se encontró el recurso de IA solicitado.";
    default:
      return parsed.message;
  }
}

export const AI_MODEL_STATUS_LABELS: Record<AIModelStatus, string> = {
  active: "Activo",
  retired: "Retirado",
};

export const AI_VERSION_STATUS_LABELS: Record<AIModelVersionStatus, string> = {
  registered: "Registrado",
  verified: "Verificado",
  available: "Disponible",
  retired: "Retirado",
};

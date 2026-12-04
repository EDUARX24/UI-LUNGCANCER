import { extractApiError } from "@/lib/api/errors";
import type {
  ProfilePhotoAcceptedMimeType,
  ProfilePhotoDownloadData,
  ProfilePhotoError,
  ProfilePhotoValidationResult,
} from "../types";

export const PROFILE_PHOTO_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MiB

export const PROFILE_PHOTO_ACCEPTED_MIME_TYPES: readonly ProfilePhotoAcceptedMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const PROFILE_PHOTO_ACCEPTED_EXTENSIONS: readonly string[] = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
] as const;

/** Default safety margin before presigned URL expiration (60 seconds). */
export const PROFILE_PHOTO_RENEWAL_BUFFER_MS = 60_000;

/** Minimum proactive renewal delay to avoid tight polling loops on short-lived URLs. */
export const PROFILE_PHOTO_MIN_RENEWAL_DELAY_MS = 5_000;

/** Default staleTime when the user has no profile photo (404). */
export const PROFILE_PHOTO_EMPTY_STALE_TIME_MS = 5 * 60 * 1000;

/** Maximum automatic reactive refresh attempts per image version when <img> fails to load. */
export const PROFILE_PHOTO_MAX_IMAGE_RECOVERY_ATTEMPTS = 1;

function hasAcceptedExtension(fileName: string): boolean {
  const normalized = fileName.trim().toLowerCase();
  return PROFILE_PHOTO_ACCEPTED_EXTENSIONS.some((ext) => normalized.endsWith(ext));
}

/**
 * Validates file type (JPEG, PNG, WebP) and max size (5 MiB) before uploading.
 */
export function validateProfilePhotoFile(file: File): ProfilePhotoValidationResult {
  if (file.size <= 0) {
    return {
      valid: false,
      code: "EMPTY_FILE",
      message: "El archivo seleccionado está vacío.",
    };
  }

  if (file.size > PROFILE_PHOTO_MAX_SIZE_BYTES) {
    return {
      valid: false,
      code: "FILE_TOO_LARGE",
      message: "La fotografía supera el límite permitido de 5 MiB.",
    };
  }

  const normalizedType = file.type.trim().toLowerCase();
  const isMimeAccepted = (PROFILE_PHOTO_ACCEPTED_MIME_TYPES as readonly string[]).includes(
    normalizedType
  );
  const isFallbackExtAccepted = normalizedType === "" && hasAcceptedExtension(file.name);

  if (!isMimeAccepted && !isFallbackExtAccepted) {
    return {
      valid: false,
      code: "INVALID_FORMAT",
      message: "Formato no compatible. Usa una imagen JPEG, PNG o WebP.",
    };
  }

  return { valid: true };
}

/**
 * Computes the adaptive renewal safety buffer so short TTLs don't collapse to 0ms.
 */
export function computeRenewalBufferMs(
  remainingMs: number,
  maxBufferMs = PROFILE_PHOTO_RENEWAL_BUFFER_MS
): number {
  if (remainingMs <= 0) return 0;
  return Math.min(maxBufferMs, Math.floor(remainingMs * 0.25));
}

/**
 * Computes milliseconds until the presigned URL should be proactively renewed,
 * or `false` when no renewal timer should be scheduled.
 */
export function computeProfilePhotoRefreshDelayMs(
  photo: ProfilePhotoDownloadData | null | undefined,
  nowMs = Date.now()
): number | false {
  if (!photo?.expires_at) return false;

  const expiresAtMs = Date.parse(photo.expires_at);
  if (Number.isNaN(expiresAtMs)) return false;

  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) {
    // Already expired on receipt (e.g. clock skew): do not enter a tight polling loop.
    return false;
  }

  const bufferMs = computeRenewalBufferMs(remainingMs);
  const targetDelay = remainingMs - bufferMs;

  if (targetDelay < PROFILE_PHOTO_MIN_RENEWAL_DELAY_MS) {
    return Math.min(remainingMs, PROFILE_PHOTO_MIN_RENEWAL_DELAY_MS);
  }

  return targetDelay;
}

/**
 * Computes React Query staleTime relative to `dataUpdatedAt` so cached URLs
 * expire before their R2 presigned signature becomes invalid.
 */
export function computeProfilePhotoStaleTimeMs(
  photo: ProfilePhotoDownloadData | null | undefined,
  dataUpdatedAt: number
): number {
  if (photo === null) return PROFILE_PHOTO_EMPTY_STALE_TIME_MS;
  if (!photo?.expires_at || !dataUpdatedAt) return 0;

  const expiresAtMs = Date.parse(photo.expires_at);
  if (Number.isNaN(expiresAtMs)) return 0;

  const ttlFromFetchMs = expiresAtMs - dataUpdatedAt;
  if (ttlFromFetchMs <= 0) return 0;

  const bufferMs = computeRenewalBufferMs(ttlFromFetchMs);
  return Math.max(0, ttlFromFetchMs - bufferMs);
}

/**
 * Returns true when a cached presigned URL is expired or within its renewal buffer.
 */
export function isProfilePhotoNearExpiry(
  photo: ProfilePhotoDownloadData | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!photo?.expires_at) return false;

  const expiresAtMs = Date.parse(photo.expires_at);
  if (Number.isNaN(expiresAtMs)) return true;

  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) return true;

  return remainingMs <= PROFILE_PHOTO_RENEWAL_BUFFER_MS;
}

/**
 * Normalizes HTTP and network errors from /users/me/profile-photo into domain categories.
 */
export function classifyProfilePhotoError(
  error: unknown,
  fallbackMessage = "No se pudo procesar la fotografía de perfil."
): ProfilePhotoError {
  const parsed = extractApiError(error, fallbackMessage);

  if (parsed.code === "ERR_NETWORK") {
    return {
      kind: "NETWORK_ERROR",
      status: parsed.status,
      code: parsed.code,
      message: "No se pudo conectar con el servidor médico. Verifica tu conexión.",
      isRetryable: true,
    };
  }

  switch (parsed.status) {
    case 401:
      return {
        kind: "UNAUTHORIZED",
        status: 401,
        code: parsed.code,
        message: "Tu sesión ha expirado. Inicia sesión nuevamente para continuar.",
        isRetryable: false,
      };
    case 403:
      return {
        kind: "FORBIDDEN",
        status: 403,
        code: parsed.code,
        message: "No tienes permiso para gestionar la fotografía de perfil.",
        isRetryable: false,
      };
    case 404:
      return {
        kind: "NOT_FOUND",
        status: 404,
        code: parsed.code,
        message: "El usuario aún no tiene una fotografía de perfil.",
        isRetryable: false,
      };
    case 409:
      return {
        kind: "CONFLICT",
        status: 409,
        code: parsed.code,
        message: "La fotografía fue modificada de forma concurrente. Inténtalo nuevamente.",
        isRetryable: true,
      };
    case 413:
      return {
        kind: "FILE_TOO_LARGE",
        status: 413,
        code: parsed.code,
        message: "La fotografía supera el límite máximo de 5 MiB.",
        isRetryable: false,
      };
    case 422:
      return {
        kind: "INVALID_FORMAT",
        status: 422,
        code: parsed.code,
        message: "El archivo no es una imagen JPEG, PNG o WebP válida.",
        isRetryable: false,
      };
    case 503:
      return {
        kind: "STORAGE_UNAVAILABLE",
        status: 503,
        code: parsed.code,
        message: "El almacenamiento de fotografías no está disponible temporalmente.",
        isRetryable: true,
      };
    default:
      return {
        kind: "UNKNOWN",
        status: parsed.status,
        code: parsed.code,
        message: parsed.message || fallbackMessage,
        isRetryable: Boolean(parsed.status && parsed.status >= 500),
      };
  }
}

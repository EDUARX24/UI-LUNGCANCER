import { z } from "zod";
import { extractApiError } from "@/lib/api/errors";

export const userUpdateSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio.")
    .max(100, "Máximo 100 caracteres."),
  last_name: z
    .string()
    .trim()
    .min(1, "Los apellidos son obligatorios.")
    .max(100, "Máximo 100 caracteres."),
  email: z
    .string()
    .trim()
    .min(3, "El correo es obligatorio.")
    .max(254, "Máximo 254 caracteres.")
    .email("Ingresa un correo electrónico institucional válido."),
});

export type UserUpdateFormData = z.infer<typeof userUpdateSchema>;

export interface AdminAuthSubject {
  roles?: string[];
  permissions?: string[];
}

/**
 * Checks whether the authenticated user holds ADMIN role and, if explicit
 * permissions are supplied by /auth/me, verifies the requested permission.
 */
export function hasAdminPermission(
  user: AdminAuthSubject | null | undefined,
  permission: string
): boolean {
  if (!user || !user.roles?.includes("ADMIN")) {
    return false;
  }
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(permission);
  }
  return true;
}

/**
 * Formats administrative HTTP error responses into clear Spanish messages
 * respecting backend status codes (401, 403, 404, 409, 422, 500+, network).
 */
export function formatAdminErrorMessage(err: unknown, fallbackMessage: string): string {
  const parsed = extractApiError(err, fallbackMessage);

  if (parsed.code === "ERR_NETWORK") {
    return "No se pudo conectar con el servidor médico. Verifica tu conexión e inténtalo nuevamente.";
  }

  switch (parsed.status) {
    case 401:
      return "Tu sesión ha expirado o no es válida (401). Inicia sesión nuevamente.";
    case 403:
      return "No cuentas con permisos suficientes para ejecutar esta operación administrativa (403).";
    case 404:
      return parsed.message || "El recurso administrativo solicitado no fue encontrado (404).";
    case 409:
      return parsed.message || "Conflicto con el estado actual o identificador duplicado (409).";
    case 422:
      return parsed.message || "Los datos enviados no cumplen las validaciones requeridas (422).";
    default:
      if (parsed.status && parsed.status >= 500) {
        return "El servidor presentó una incidencia temporal. Intenta nuevamente en unos momentos.";
      }
      return parsed.message || fallbackMessage;
  }
}

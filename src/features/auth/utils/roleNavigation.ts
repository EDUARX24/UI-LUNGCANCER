import type { UserProfile } from "../types";

export type PortalPrimaryRole = "ADMIN" | "RADIOLOGIST" | "PATIENT" | "USER";

export interface RoleHomeDestination {
  to: string;
  label: string;
  description: string;
}

/**
 * Resolves deterministic workspace priority when a user holds multiple roles:
 * ADMIN > RADIOLOGIST > PATIENT > USER.
 * Used strictly for choosing default landing/context without granting extra permissions.
 */
export function resolvePrimaryRole(roles: string[] = []): PortalPrimaryRole {
  if (roles.includes("ADMIN")) return "ADMIN";
  if (roles.includes("RADIOLOGIST")) return "RADIOLOGIST";
  if (roles.includes("PATIENT")) return "PATIENT";
  return "USER";
}

/**
 * Resolves a safe, authorized landing route based on the current session and role.
 * Never triggers automatic redirects; used for explicit user navigation and role entry points.
 */
export function resolveSafeHomeDestination(
  user: UserProfile | null | undefined,
  isAuthenticated: boolean
): RoleHomeDestination {
  if (!isAuthenticated || !user) {
    return {
      to: "/login",
      label: "Ir a Iniciar Sesión",
      description: "Accede con tus credenciales para entrar al entorno autorizado.",
    };
  }

  const primaryRole = resolvePrimaryRole(user.roles ?? []);

  switch (primaryRole) {
    case "ADMIN":
      return {
        to: "/admin",
        label: "Ir al Panel Administrativo",
        description: "Regresa al entorno autorizado de administración clínica.",
      };
    case "RADIOLOGIST":
      return {
        to: "/radiologist",
        label: "Ir a Estación Radiológica",
        description: "Regresa a tu estación radiológica autorizada.",
      };
    case "PATIENT":
      return {
        to: "/my-record",
        label: "Ir a Mi Expediente",
        description: "Regresa a tu portal de paciente autorizado.",
      };
    default:
      return {
        to: "/session",
        label: "Ir a Mi Sesión",
        description: "Consulta tu estado de sesión autenticada.",
      };
  }
}

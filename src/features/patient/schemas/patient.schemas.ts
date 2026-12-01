import { z } from "zod";
import { extractApiError } from "@/lib/api/errors";
import type { PatientSex, PatientStatus } from "../types";

export const PATIENT_SEX_OPTIONS: ReadonlyArray<{ value: PatientSex; label: string }> = [
  { value: "female", label: "Femenino" },
  { value: "male", label: "Masculino" },
  { value: "other", label: "Otro" },
  { value: "unknown", label: "Desconocido" },
];

export const PATIENT_IDENTIFICATION_TYPE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: "dni", label: "DNI" },
  { value: "nie", label: "NIE" },
  { value: "passport", label: "Pasaporte" },
  { value: "nhc", label: "NHC / Historia Clínica" },
  { value: "other", label: "Otro documento" },
];

export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export const patientFormSchema = z
  .object({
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
    birth_date: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
        "Ingresa una fecha válida con formato YYYY-MM-DD."
      )
      .refine(
        (value) => value === "" || value <= getTodayLocalIsoDate(),
        "La fecha de nacimiento no puede ser futura."
      ),
    sex: z.enum(["", "female", "male", "other", "unknown"]),
    identification_type: z
      .string()
      .trim()
      .max(30, "Máximo 30 caracteres.")
      .transform((val) => val.toLowerCase()),
    identification_number: z.string().trim().max(100, "Máximo 100 caracteres."),
  })
  .superRefine((data, ctx) => {
    const hasType = Boolean(data.identification_type);
    const hasNumber = Boolean(data.identification_number);

    if (hasType !== hasNumber) {
      const message =
        "El tipo y el número de identificación deben proporcionarse juntos.";
      if (!hasType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message,
          path: ["identification_type"],
        });
      }
      if (!hasNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message,
          path: ["identification_number"],
        });
      }
    }
  });

export type PatientFormValues = z.infer<typeof patientFormSchema>;

/**
 * Verifies whether the authenticated user explicitly holds a given permission.
 * Returns false whenever permissions are absent or cannot be verified.
 */
export function hasVerifiedPatientPermission(
  user: { roles?: string[]; permissions?: string[] } | null | undefined,
  permission: string
): boolean {
  if (!user || !Array.isArray(user.permissions)) {
    return false;
  }
  return user.permissions.includes(permission);
}

/**
 * Formats patient HTTP error responses into clear, non-sensitive Spanish messages.
 */
export function formatPatientErrorMessage(err: unknown, fallbackMessage: string): string {
  const parsed = extractApiError(err, fallbackMessage);

  switch (parsed.status) {
    case 400:
      return parsed.message || "Solicitud inválida. Verifica los datos ingresados.";
    case 401:
      return "Tu sesión ha expirado o no estás autenticado. Inicia sesión nuevamente.";
    case 403:
      return "No tienes permisos suficientes para realizar esta operación sobre el paciente.";
    case 404:
      return "No se encontró el expediente del paciente solicitado.";
    case 409:
      return "Ya existe un paciente registrado con el mismo documento de identificación o hay un conflicto con los datos.";
    case 422:
      return "Los datos ingresados no cumplen las validaciones requeridas por el servidor.";
    default:
      return parsed.message;
  }
}

/**
 * Mirrors PATIENT_TRANSITIONS from FastAPI (`lungseg_api/services/patients.py`).
 */
export const PATIENT_ALLOWED_TRANSITIONS: Record<PatientStatus, ReadonlyArray<PatientStatus>> = {
  active: ["inactive", "archived"],
  inactive: ["active", "archived"],
  archived: ["active", "inactive"],
};

export interface PatientTransitionMeta {
  targetStatus: PatientStatus;
  actionLabel: string;
  confirmTitle: string;
  confirmDescription: string;
  confirmButtonLabel: string;
  variant: "default" | "destructive";
}

export function getPatientTransitionMeta(
  currentStatus: PatientStatus,
  targetStatus: PatientStatus
): PatientTransitionMeta {
  if (targetStatus === "archived") {
    return {
      targetStatus,
      actionLabel: "Archivar paciente",
      confirmTitle: "Confirmar archivado del paciente",
      confirmDescription:
        "El expediente pasará a estado archivado y dejará de estar disponible para consulta propia del paciente (/patients/me). Esta acción queda registrada en auditoría y puede revertirse restaurando el expediente.",
      confirmButtonLabel: "Archivar paciente",
      variant: "destructive",
    };
  }

  if (currentStatus === "archived") {
    return {
      targetStatus,
      actionLabel:
        targetStatus === "active" ? "Restaurar como activo" : "Restaurar como inactivo",
      confirmTitle: "Confirmar restauración del expediente",
      confirmDescription:
        targetStatus === "active"
          ? "El expediente archivado se restaurará al estado activo para operación administrativa habitual."
          : "El expediente archivado se restaurará en estado inactivo.",
      confirmButtonLabel:
        targetStatus === "active" ? "Restaurar como activo" : "Restaurar como inactivo",
      variant: "default",
    };
  }

  if (targetStatus === "inactive") {
    return {
      targetStatus,
      actionLabel: "Inactivar paciente",
      confirmTitle: "Confirmar inactivación del paciente",
      confirmDescription:
        "El expediente pasará a estado inactivo. Podrás reactivarlo o archivarlo posteriormente y el cambio quedará auditado.",
      confirmButtonLabel: "Inactivar paciente",
      variant: "destructive",
    };
  }

  return {
    targetStatus,
    actionLabel: "Activar paciente",
    confirmTitle: "Confirmar activación del paciente",
    confirmDescription:
      "El expediente volverá a estar activo en el registro administrativo de LungSeg.",
    confirmButtonLabel: "Activar paciente",
    variant: "default",
  };
}

/**
 * Checks whether the current user is an ADMIN allowed to change patient lifecycle status.
 * If `/auth/me` does not supply an explicit permissions list, ADMIN is permitted in UI
 * and FastAPI enforces `patients:change_status` server-side.
 */
export function canUserChangePatientStatus(
  user: { roles?: string[]; permissions?: string[] } | null | undefined
): boolean {
  if (!user || !user.roles?.includes("ADMIN")) {
    return false;
  }
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes("patients:change_status");
  }
  return true;
}

/**
 * Checks whether the current user is an ADMIN allowed to link/unlink patient accounts.
 */
export function canUserLinkPatient(
  user: { roles?: string[]; permissions?: string[] } | null | undefined
): boolean {
  if (!user || !user.roles?.includes("ADMIN")) {
    return false;
  }
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes("patients:link");
  }
  return true;
}

/**
 * Checks whether the current user is an ADMIN allowed to query user accounts (`users:read`).
 */
export function canUserReadUsers(
  user: { roles?: string[]; permissions?: string[] } | null | undefined
): boolean {
  if (!user || !user.roles?.includes("ADMIN")) {
    return false;
  }
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes("users:read");
  }
  return true;
}

/**
 * Formats link/unlink HTTP errors (400, 401, 403, 404, 409, 422) without exposing sensitive data.
 */
export function formatPatientLinkErrorMessage(err: unknown, fallbackMessage: string): string {
  const parsed = extractApiError(err, fallbackMessage);

  if (parsed.status === 403) {
    if (parsed.code === "ACCOUNT_INACTIVE") {
      return "La cuenta de usuario seleccionada no está activa y no puede vincularse.";
    }
    return "No tienes permisos suficientes o la cuenta seleccionada no cuenta con el rol PATIENT.";
  }

  if (parsed.status === 409) {
    return "El expediente ya tiene una cuenta vinculada o la cuenta seleccionada ya pertenece a otro paciente.";
  }

  return formatPatientErrorMessage(err, fallbackMessage);
}

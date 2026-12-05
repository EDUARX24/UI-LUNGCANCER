import type { LucideIcon } from "lucide-react";
import {
  Cpu,
  Eye,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  UserRound,
} from "lucide-react";

export type RadiologySectionId =
  | "dashboard"
  | "studies"
  | "evaluations"
  | "history"
  | "profile"
  | "dicom-viewer"
  | "ai-validation";

export type RadiologyReservedSectionId =
  | "studies"
  | "evaluations"
  | "history"
  | "dicom-viewer"
  | "ai-validation";

export interface RadiologyNavItem {
  id: RadiologySectionId;
  label: string;
  to: string;
  end?: boolean;
  icon: LucideIcon;
  group: "primary" | "reserved";
  status: "active" | "pending" | "reserved";
  statusTag?: string;
  description: string;
}

/**
 * Canonical route and navigation map for the RADIOLOGIST portal (UI-RAD-01).
 * Uses only existing backend RBAC role `RADIOLOGIST` without inventing backend permissions.
 */
export const RADIOLOGY_ROUTES = {
  root: "/radiologist",
  studies: "/radiologist/studies",
  evaluations: "/radiologist/evaluations",
  history: "/radiologist/history",
  dicomViewer: "/radiologist/dicom-viewer",
  aiValidation: "/radiologist/ai-validation",
  profile: "/session",
} as const;

export const RADIOLOGY_NAV_ITEMS: readonly RadiologyNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    to: RADIOLOGY_ROUTES.root,
    end: true,
    icon: LayoutDashboard,
    group: "primary",
    status: "active",
    description:
      "Resumen de la estación radiológica, identidad clínica verificada y estado real de plataforma.",
  },
  {
    id: "studies",
    label: "Estudios",
    to: RADIOLOGY_ROUTES.studies,
    icon: Layers,
    group: "primary",
    status: "pending",
    statusTag: "UI-RAD-02",
    description:
      "Espacio base para la bandeja de estudios tomográficos (TC) y series DICOM asignadas.",
  },
  {
    id: "evaluations",
    label: "Evaluaciones",
    to: RADIOLOGY_ROUTES.evaluations,
    icon: FileText,
    group: "primary",
    status: "pending",
    statusTag: "UI-RAD-03",
    description:
      "Espacio base para evaluaciones radiológicas, hallazgos estructurados y dictámenes médicos.",
  },
  {
    id: "history",
    label: "Historial",
    to: RADIOLOGY_ROUTES.history,
    icon: History,
    group: "primary",
    status: "pending",
    statusTag: "UI-RAD-03",
    description:
      "Espacio base para el historial de lecturas completadas y trazabilidad clínica del especialista.",
  },
  {
    id: "profile",
    label: "Mi perfil",
    to: RADIOLOGY_ROUTES.profile,
    icon: UserRound,
    group: "primary",
    status: "active",
    description:
      "Fotografía de perfil, resumen de cuenta verificada y gestión de sesiones activas.",
  },
  {
    id: "dicom-viewer",
    label: "Visor DICOM",
    to: RADIOLOGY_ROUTES.dicomViewer,
    icon: Eye,
    group: "reserved",
    status: "reserved",
    statusTag: "RESERVADO",
    description:
      "Navegación reservada para el futuro visor multicorte de estudios DICOM (pendiente de almacenamiento DICOM).",
  },
  {
    id: "ai-validation",
    label: "Validación IA",
    to: RADIOLOGY_ROUTES.aiValidation,
    icon: Cpu,
    group: "reserved",
    status: "reserved",
    statusTag: "RESERVADO",
    description:
      "Navegación reservada para la validación clínica de segmentación pulmonar asistida por IA (modelo no habilitado).",
  },
] as const;

export const RADIOLOGY_PRIMARY_NAV_ITEMS = RADIOLOGY_NAV_ITEMS.filter(
  (item) => item.group === "primary"
);

export const RADIOLOGY_RESERVED_NAV_ITEMS = RADIOLOGY_NAV_ITEMS.filter(
  (item) => item.group === "reserved"
);

export function resolveRadiologyNavItemByPath(pathname: string): RadiologyNavItem {
  const exact = RADIOLOGY_NAV_ITEMS.find((item) => item.to === pathname);
  if (exact) return exact;

  const prefixMatch = RADIOLOGY_NAV_ITEMS.find(
    (item) => item.to !== RADIOLOGY_ROUTES.root && pathname.startsWith(`${item.to}/`)
  );
  return prefixMatch ?? RADIOLOGY_NAV_ITEMS[0];
}

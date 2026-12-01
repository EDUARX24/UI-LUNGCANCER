import { Badge } from "@/components/ui/badge";
import type { PatientStatus } from "../types";

const PATIENT_STATUS_STYLES: Record<
  PatientStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: {
    label: "Activo",
    badgeClass: "bg-[#065f46]/30 text-[#34d399] border-[#065f46]/50",
    dotClass: "bg-[#34d399]",
  },
  inactive: {
    label: "Inactivo",
    badgeClass: "bg-amber-950/50 text-amber-300 border-amber-800/50",
    dotClass: "bg-amber-400",
  },
  archived: {
    label: "Archivado",
    badgeClass: "bg-[#18181b] text-[#a1a1aa] border-[#27272a]",
    dotClass: "bg-[#71717a]",
  },
};

export function PatientStatusBadge({ status }: { status: PatientStatus }) {
  const style = PATIENT_STATUS_STYLES[status] ?? PATIENT_STATUS_STYLES.archived;

  return (
    <Badge
      variant="outline"
      className={`gap-1.5 px-2 py-0.5 text-[11px] font-medium ${style.badgeClass}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${style.dotClass} ${
          status === "active" ? "animate-pulse" : ""
        }`}
      />
      {style.label}
    </Badge>
  );
}

/**
 * Formats an ISO timestamp into a concise Spanish locale date-time string.
 */
export function formatDateTime(iso: string | null | undefined, emptyLabel = "Nunca"): string {
  if (!iso) return emptyLabel;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Formats a calendar ISO date (YYYY-MM-DD) without timezone day-shift.
 */
export function formatIsoDate(isoDate: string | null | undefined, emptyLabel = "No especificada"): string {
  if (!isoDate) return emptyLabel;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localDate = new Date(year, month - 1, day);
  if (Number.isNaN(localDate.getTime())) return isoDate;
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(localDate);
}

/**
 * Computes two-letter uppercase initials from first and last name.
 */
export function getInitials(firstName?: string | null, lastName?: string | null, email?: string): string {
  const first = (firstName || "").trim();
  const last = (lastName || "").trim();
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  if (first) {
    return first.slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return "US";
}

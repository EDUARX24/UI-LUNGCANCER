import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Lock,
  RefreshCw,
} from "lucide-react";
import { useAuditEventsQuery } from "../hooks/useAdmin";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";

interface AuditStreamCardProps {
  enabled?: boolean;
}

const STREAM_PAGE_SIZE = 5;

export function AuditStreamCard({ enabled = true }: AuditStreamCardProps) {
  const [page, setPage] = useState(1);

  const auditQuery = useAuditEventsQuery(
    {
      page,
      size: STREAM_PAGE_SIZE,
    },
    { enabled }
  );

  const events = auditQuery.data?.data ?? [];
  const total = auditQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / STREAM_PAGE_SIZE));

  return (
    <section
      aria-label="Eventos recientes de auditoría"
      className="p-4 sm:p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col gap-4 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-4 h-4 text-[#a78bfa] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold tracking-tight text-[#fafafa] uppercase font-mono truncate">
              Auditoría Reciente
            </h2>
            <p className="text-[10px] font-mono text-[#8b8b94] truncate">
              GET /api/v1/audit/events
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!enabled || auditQuery.isFetching}
          onClick={() => void auditQuery.refetch()}
          aria-label="Actualizar eventos recientes de auditoría"
          className="p-1.5 rounded-lg bg-[#121215] hover:bg-[#18181b] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] disabled:opacity-40"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${auditQuery.isFetching ? "animate-spin text-[#a78bfa]" : ""}`}
          />
        </button>
      </div>

      {/* Body */}
      {!enabled ? (
        <div className="p-4 rounded-lg bg-[#09090b] border border-[#27272a] flex items-start gap-2.5 text-xs text-[#a1a1aa]">
          <Lock className="w-4 h-4 text-[#71717a] shrink-0 mt-0.5" />
          <span>Permiso requerido para consultar el registro de auditoría.</span>
        </div>
      ) : auditQuery.isLoading ? (
        <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs font-mono text-[#a1a1aa]">
          <Loader2 className="w-5 h-5 animate-spin text-[#a78bfa]" />
          <span>Cargando eventos de auditoría...</span>
        </div>
      ) : auditQuery.isError ? (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#3b1111]/40 border border-[#ef4444]/40 flex flex-col gap-2 text-xs text-[#fca5a5]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
            <span>
              {extractApiError(
                auditQuery.error,
                "No se pudieron consultar los eventos de auditoría."
              ).message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void auditQuery.refetch()}
            className="self-start text-[11px] font-mono underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
          >
            Reintentar
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="py-6 text-center text-xs text-[#71717a] font-mono">
          No hay eventos de auditoría registrados.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col divide-y divide-[#18181b]">
            {events.map((ev) => {
              const dotClass =
                ev.outcome === "success"
                  ? "bg-[#34d399]"
                  : ev.outcome === "blocked"
                  ? "bg-amber-400"
                  : "bg-[#ef4444]";
              const outcomeClass =
                ev.outcome === "success"
                  ? "bg-[#065f46]/30 text-[#34d399] border-[#065f46]/50"
                  : ev.outcome === "blocked"
                  ? "bg-amber-950/50 text-amber-300 border-amber-800/50"
                  : "bg-[#3b1111]/50 text-[#fca5a5] border-[#ef4444]/40";

              return (
                <div key={ev.id} className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                      <span className="text-xs font-mono font-semibold text-[#fafafa] truncate">
                        {ev.event_type}
                      </span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border shrink-0 ${outcomeClass}`}
                    >
                      {ev.outcome}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 pl-3.5 text-[10px] font-mono text-[#8b8b94]">
                    <span>{formatDateTime(ev.occurred_at, "-")}</span>
                    <span>IP: {ev.ip_address || "N/A"}</span>
                  </div>

                  {ev.target_user_id && (
                    <div className="pl-3.5 text-[10px] font-mono">
                      <Link
                        to={`/admin/users/${ev.target_user_id}`}
                        className="text-[#a78bfa] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                      >
                        Objetivo: {ev.target_user_id.slice(0, 8)}...
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Server Pagination Controls */}
          {total > STREAM_PAGE_SIZE && (
            <div className="pt-2 border-t border-[#18181b] flex items-center justify-between gap-2 text-[10px] font-mono text-[#a1a1aa]">
              <span>
                Pág. {page}/{totalPages} · {total} eventos
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1 || auditQuery.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Eventos anteriores"
                  className="p-1 rounded bg-[#121215] hover:bg-[#18181b] border border-[#27272a] text-[#fafafa] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || auditQuery.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Siguientes eventos"
                  className="p-1 rounded bg-[#121215] hover:bg-[#18181b] border border-[#27272a] text-[#fafafa] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full Log Link */}
      <Link
        to="/admin/audit"
        className="w-full py-2 text-center text-xs text-[#a1a1aa] hover:text-[#fafafa] bg-[#09090b] rounded-lg hover:bg-[#18181b] border border-[#27272a] transition-colors font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
      >
        Ver Log Completo de Auditoría
      </Link>
    </section>
  );
}

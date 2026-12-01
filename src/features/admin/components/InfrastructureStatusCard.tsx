import { Activity, AlertCircle, Database, Info, Loader2, RefreshCw, Server } from "lucide-react";
import { useApiHealthQuery, useApiReadinessQuery } from "@/features/auth/hooks/useAuthQueries";
import { extractApiError } from "@/lib/api/errors";

export function InfrastructureStatusCard() {
  const healthQuery = useApiHealthQuery();
  const readinessQuery = useApiReadinessQuery();

  const isRefreshing = healthQuery.isFetching || readinessQuery.isFetching;
  const hasAnyError = healthQuery.isError || readinessQuery.isError;

  const handleRefresh = () => {
    void healthQuery.refetch();
    void readinessQuery.refetch();
  };

  return (
    <section
      aria-label="Estado de API y dependencias"
      className="p-4 sm:p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col gap-4 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <Server className="w-4 h-4 text-[#a78bfa] shrink-0 mt-0.5" />
          <h2 className="text-xs font-semibold tracking-tight text-[#fafafa] uppercase font-mono leading-snug break-words">
            Estado de API y Dependencias
          </h2>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          aria-label="Actualizar estado de API y base de datos"
          className="p-1.5 rounded-lg bg-[#121215] hover:bg-[#18181b] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#a78bfa]" : ""}`} />
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {/* Item 1: GET /api/v1/health */}
        <div className="p-3 rounded-lg bg-[#09090b] border border-[#27272a] flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-1.5 rounded bg-[#18181b] text-[#a78bfa] mt-0.5 shrink-0">
                <Activity className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-xs font-medium text-[#fafafa] leading-snug break-words">
                  API Backend (FastAPI)
                </span>
                <span className="text-[10px] font-mono text-[#8b8b94] leading-snug break-all">
                  GET /api/v1/health
                  {healthQuery.data?.service ? ` · ${healthQuery.data.service}` : ""}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end shrink-0">
              {healthQuery.isLoading ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#a1a1aa]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Verificando...
                </span>
              ) : healthQuery.isError ? (
                <span className="text-[10px] font-mono text-[#fca5a5] font-medium">
                  NO DISPONIBLE
                </span>
              ) : (
                <span className="text-[10px] font-mono text-[#34d399] font-medium">
                  {(healthQuery.data?.status || "healthy").toUpperCase()}
                </span>
              )}
            </div>
          </div>

          {healthQuery.isError && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#18181b] text-[11px] text-[#fca5a5]">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                <span className="truncate">
                  {extractApiError(healthQuery.error, "No se pudo consultar /health.").message}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void healthQuery.refetch()}
                className="text-[#fafafa] underline font-mono text-[10px] shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                Reintentar
              </button>
            </div>
          )}
        </div>

        {/* Item 2: GET /api/v1/ready */}
        <div className="p-3 rounded-lg bg-[#09090b] border border-[#27272a] flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-1.5 rounded bg-[#18181b] text-[#34d399] mt-0.5 shrink-0">
                <Database className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-xs font-medium text-[#fafafa] leading-snug break-words">
                  Dependencias (PostgreSQL)
                </span>
                <span className="text-[10px] font-mono text-[#8b8b94] leading-snug break-all">
                  GET /api/v1/ready
                  {readinessQuery.data?.service ? ` · ${readinessQuery.data.service}` : ""}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end shrink-0">
              {readinessQuery.isLoading ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#a1a1aa]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Verificando...
                </span>
              ) : readinessQuery.isError ? (
                <span className="text-[10px] font-mono text-[#fca5a5] font-medium">
                  NO DISPONIBLE
                </span>
              ) : (
                <span className="text-[10px] font-mono text-[#34d399] font-medium">
                  {(readinessQuery.data?.status || "ready").toUpperCase()}
                </span>
              )}
            </div>
          </div>

          {readinessQuery.isError && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#18181b] text-[11px] text-[#fca5a5]">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                <span className="truncate">
                  {extractApiError(readinessQuery.error, "No se pudo consultar /ready.").message}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void readinessQuery.refetch()}
                className="text-[#fafafa] underline font-mono text-[10px] shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                Reintentar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scope Notice */}
      <div
        className={`p-3 rounded-lg border flex items-start gap-2 text-[11px] leading-relaxed ${
          hasAnyError
            ? "bg-[#3b1111]/25 border-[#ef4444]/30 text-[#fca5a5]"
            : "bg-[#121215] border-[#27272a] text-[#a1a1aa]"
        }`}
      >
        <Info className="w-3.5 h-3.5 text-[#a78bfa] shrink-0 mt-0.5" />
        <span>
          <code className="font-mono text-[#fafafa]">/ready</code> comprueba únicamente la
          conectividad de base de datos del backend; no implica disponibilidad de nodos PACS,
          DICOM, GPU ni módulos de inferencia IA.
        </span>
      </div>
    </section>
  );
}

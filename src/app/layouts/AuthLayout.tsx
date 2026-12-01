import { Outlet, Link } from "react-router-dom";
import { ShieldCheck, Activity, Database } from "lucide-react";
import { useApiHealthQuery, useApiReadinessQuery } from "@/features/auth/hooks/useAuthQueries";

export function AuthLayout() {
  const healthQuery = useApiHealthQuery({ staleTime: 60 * 1000 });
  const readinessQuery = useApiReadinessQuery({ staleTime: 60 * 1000 });

  const apiLabel = healthQuery.isLoading
    ? "API: Verificando..."
    : healthQuery.isError
    ? "API: No disponible"
    : `API: ${(healthQuery.data?.status || "healthy").toUpperCase()}`;

  const dbLabel = readinessQuery.isLoading
    ? "BD: Verificando..."
    : readinessQuery.isError
    ? "BD: No disponible"
    : `BD: ${(readinessQuery.data?.status || "ready").toUpperCase()}`;

  return (
    <div className="relative min-h-screen bg-[#09090b] text-[#fafafa] flex flex-col justify-between selection:bg-[#a78bfa]/25 selection:text-[#c4b5fd] overflow-x-hidden">
      {/* Background ambient lighting */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(124,58,237,0.12),rgba(9,9,11,0))]"
      />
      <div
        aria-hidden="true"
        className="fixed -top-40 -right-40 w-96 h-96 bg-[#a78bfa]/8 rounded-full blur-3xl pointer-events-none"
      />

      {/* Header bar */}
      <header className="relative z-10 w-full px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3 border-b border-[#27272a]/40 bg-[#09090b]/60 backdrop-blur-md">
        <Link
          to="/"
          className="flex items-center gap-3 group min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
        >
          <div className="h-9 w-9 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shadow-sm group-hover:border-[#a78bfa]/50 transition-colors shrink-0">
            <Activity className="w-5 h-5 transition-transform group-hover:scale-105" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm tracking-tight text-[#fafafa]">
                PulmoScan <span className="text-[#a78bfa]">AI</span>
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#18181b] text-[#a1a1aa] border border-[#27272a]">
                v2.4
              </span>
            </div>
            <span className="text-[10px] text-[#8b8b94] font-mono truncate">
              Plataforma Clínica LungSeg
            </span>
          </div>
        </Link>

        <div className="hidden sm:flex items-center gap-2.5 text-xs font-mono shrink-0">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#121215] border border-[#27272a] text-[#a1a1aa]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                healthQuery.isError
                  ? "bg-[#ef4444]"
                  : healthQuery.isLoading
                  ? "bg-[#a1a1aa] animate-pulse"
                  : "bg-[#34d399]"
              }`}
            />
            <span className="text-[11px]">{apiLabel}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#121215] border border-[#27272a] text-[#a1a1aa]">
            <Database
              className={`w-3 h-3 ${
                readinessQuery.isError
                  ? "text-[#ef4444]"
                  : readinessQuery.isLoading
                  ? "text-[#a1a1aa]"
                  : "text-[#34d399]"
              }`}
            />
            <span className="text-[11px]">{dbLabel}</span>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>

      {/* Global Clinical Compliance Footer */}
      <footer className="relative z-10 w-full py-4 px-4 sm:px-6 border-t border-[#27272a]/40 bg-[#09090b]/80 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-[11px] text-[#8b8b94] text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
            <span className="font-mono uppercase tracking-wider text-[10px] text-[#a1a1aa]">
              Acceso Clínico Protegido · Sesión Segura
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-mono">
            <span>{apiLabel}</span>
            <span className="text-[#3f3f46]">·</span>
            <span className="text-[#a1a1aa]">{dbLabel}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

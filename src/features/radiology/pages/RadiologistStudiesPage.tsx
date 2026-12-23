import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Layers, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { useAuth } from "@/features/auth/context/AuthContext";
import { canCreateStudy, canReadStudies, useAssignedStudiesQuery } from "@/features/studies/hooks/useStudies";
import {
  StudyAccessDenied, StudyLoading, StudyReadError, StudyStatusBadge,
} from "@/features/studies/components/StudyReadUI";
import { formatIsoDate } from "@/lib/formatters";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";
import type { StudyStatus } from "@/features/studies/types";

const sizes = [10, 20, 50, 100];

export function RadiologistStudiesPage() {
  const { user, isAuthenticated } = useAuth();
  const [search, setSearch] = useSearchParams();
  const statusValue = search.get("status");
  const status: StudyStatus | undefined = statusValue === "active" || statusValue === "archived"
    ? statusValue : undefined;
  const requestedPage = Number(search.get("page") ?? 1);
  const requestedSize = Number(search.get("size") ?? 20);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 1 ? requestedPage : 1;
  const size = sizes.includes(requestedSize) ? requestedSize : 20;
  const query = useAssignedStudiesQuery({ page, size, status });
  const returnFilters = new URLSearchParams({ page: String(page), size: String(size) });
  if (status) returnFilters.set("status", status);

  function updateFilters(nextPage: number, nextSize: number, nextStatus?: StudyStatus) {
    const params = new URLSearchParams({ page: String(nextPage), size: String(nextSize) });
    if (nextStatus) params.set("status", nextStatus);
    setSearch(params);
  }

  if (!isAuthenticated || !canReadStudies(user, "RADIOLOGIST")) return <StudyAccessDenied />;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-[#27272a] bg-[#18181b] p-3 text-[#a78bfa]">
            <Layers aria-hidden="true" className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">Estudios Radiológicos</h1>
            <p className="mt-1 text-sm text-[#a1a1aa]">
              Estudios tomográficos asignados a tu cuenta. Consulta de metadatos y series CT.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />Actualizar
          </Button>
          {canCreateStudy(user) && (
            <Button asChild size="sm">
              <Link to={`${RADIOLOGY_ROUTES.studies}/new`}><Plus aria-hidden="true" className="mr-2 h-4 w-4" />Nuevo estudio</Link>
            </Button>
          )}
        </div>
      </header>
      <Card className="overflow-hidden bg-[#0c0c0f] border-[#27272a]">
        <CardHeader className="flex flex-col gap-3 border-b border-[#27272a] sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Mis estudios asignados</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="study-status" className="text-[#a1a1aa]">Estado</label>
            <select
              id="study-status"
              className="rounded-md border border-[#27272a] bg-[#121215] px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              value={status ?? ""}
              onChange={(event) => updateFilters(1, size, event.target.value === "" ? undefined : event.target.value as StudyStatus)}
            >
              <option value="">Todos</option>
              <option value="active">Activos</option>
              <option value="archived">Archivados</option>
            </select>
          </div>
        </CardHeader>
        {query.isFetching || query.isPending ? <StudyLoading label="Consultando estudios asignados…" /> : query.isError ? (
          <CardContent className="p-4">
            <StudyReadError error={query.error} retry={() => void query.refetch()} label="Reintentar estudios" />
          </CardContent>
        ) : (
          <>
            {query.data.data.length === 0 ? (
              <CardContent className="space-y-3 p-8 text-center text-sm text-[#a1a1aa]">
                <p>{query.data.total === 0 ? "No hay estudios asignados con los filtros seleccionados." : "Esta página ya no contiene estudios."}</p>
                {page > 1 && (
                  <Button variant="outline" onClick={() => updateFilters(1, size, status)}>Volver a la primera página</Button>
                )}
              </CardContent>
            ) : (
              <ul className="divide-y divide-[#27272a]" aria-label="Estudios asignados">
                {query.data.data.map((study) => (
                  <li key={study.id} className="grid min-w-0 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-xs text-[#a1a1aa]">Estudio</p>
                      <p className="break-words font-medium">{study.title}</p>
                      <div className="mt-1"><StudyStatusBadge status={study.status} /></div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#a1a1aa]">Paciente</p>
                      <p className="break-words text-sm">{study.patient.first_name} {study.patient.last_name}</p>
                      <p className="break-words text-xs text-[#a1a1aa]">{study.patient.patient_code}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#a1a1aa]">Fecha del estudio</p>
                      <p className="text-sm">{formatIsoDate(study.study_date)}</p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="justify-self-start">
                      <Link
                        to={`${RADIOLOGY_ROUTES.studies}/${encodeURIComponent(study.id)}?${returnFilters}`}
                        aria-label={`Ver estudio ${study.title}`}
                      >
                        Ver detalle <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {page <= Math.max(1, Math.ceil(query.data.total / size)) && (
              <PaginationBar
                page={query.data.page}
                size={query.data.size}
                total={query.data.total}
                itemLabel="estudios"
                sizeOptions={sizes}
                onPageChange={(next) => updateFilters(next, size, status)}
                onSizeChange={(next) => updateFilters(1, next, status)}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}

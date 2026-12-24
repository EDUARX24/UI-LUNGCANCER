import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, RefreshCw, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { useAuth } from "@/features/auth/context/AuthContext";
import {
  canReadStudies, canUpdateStudy, isStudyId, StudyScopeError, useAssignedStudyQuery, useStudySeriesQuery,
} from "@/features/studies/hooks/useStudies";
import {
  IngestionStatusBadge, StudyAccessDenied, StudyLoading, StudyReadError, StudyStatusBadge,
} from "@/features/studies/components/StudyReadUI";
import { formatDateTime, formatIsoDate } from "@/lib/formatters";
import { extractApiError } from "@/lib/api/errors";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[#a1a1aa]">{label}</dt>
      <dd className="mt-1 break-words text-sm">{value}</dd>
    </div>
  );
}

function StudyDetail({ studyId }: { studyId: string }) {
  const { user, isAuthenticated } = useAuth();
  const { search, state } = useLocation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const detail = useAssignedStudyQuery(studyId);
  const study = detail.isSuccess && !detail.isFetching ? detail.data : undefined;
  const series = useStudySeriesQuery(studyId, study, { page, size });
  const seriesStatus = extractApiError(series.error).status;
  const seriesAccessDenied = series.isError && (
    series.error instanceof StudyScopeError || [401, 403, 404].includes(seriesStatus ?? 0)
  );

  async function refreshStudy() {
    const result = await detail.refetch();
    if (result.isSuccess) {
      await queryClient.invalidateQueries({ queryKey: series.queryKey, exact: true });
    }
  }

  if (!isAuthenticated || !canReadStudies(user, "RADIOLOGIST")) return <StudyAccessDenied />;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline" size="sm">
          <Link to={`${RADIOLOGY_ROUTES.studies}${search}`}>
            <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />Volver a Estudios
          </Link>
        </Button>
        {isStudyId(studyId) && (
          <Button variant="outline" size="sm" disabled={detail.isFetching || series.isFetching} onClick={() => void refreshStudy()}>
            <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />Actualizar detalle
          </Button>
        )}
      </div>
      {!isStudyId(studyId) ? (
        <Alert variant="destructive"><AlertDescription>El identificador del estudio no es válido.</AlertDescription></Alert>
      ) : detail.isFetching || detail.isPending ? (
        <StudyLoading label="Consultando detalle del estudio…" />
      ) : detail.isError ? (
        <StudyReadError error={detail.error} retry={() => void detail.refetch()} label="Reintentar detalle" />
      ) : seriesAccessDenied ? (
        <StudyReadError error={series.error} retry={() => void refreshStudy()} label="Reintentar acceso al estudio" />
      ) : study && (
        <>
          {state?.updatedStudyId === study.id && (
            <Alert><AlertDescription role="status">Estudio actualizado correctamente.</AlertDescription></Alert>
          )}
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#a1a1aa]">Detalle del estudio</p>
              <h1 className="mt-1 break-words text-xl font-bold sm:text-2xl">{study.title}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StudyStatusBadge status={study.status} />
              {canUpdateStudy(user, study) && (
                <Button asChild size="sm">
                  <Link to={`${RADIOLOGY_ROUTES.studies}/${study.id}/edit${search}`}>
                    <Pencil aria-hidden="true" className="mr-2 h-4 w-4" />Editar estudio
                  </Link>
                </Button>
              )}
            </div>
          </header>
          <Card className="bg-[#0c0c0f] border-[#27272a]">
            <CardHeader><CardTitle className="text-base">Datos del estudio</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                <DetailField label="Paciente" value={`${study.patient.first_name} ${study.patient.last_name}`} />
                <DetailField label="Código de paciente" value={study.patient.patient_code} />
                <DetailField label="Fecha del estudio" value={formatIsoDate(study.study_date)} />
                <DetailField label="Identificador del estudio" value={study.id} />
                <DetailField label="Radiólogo asignado" value={study.assigned_radiologist ? `${study.assigned_radiologist.first_name} ${study.assigned_radiologist.last_name}` : "No especificado"} />
                <DetailField label="Registrado" value={formatDateTime(study.created_at)} />
                <DetailField label="Última actualización" value={formatDateTime(study.updated_at)} />
                {study.archived_at && <DetailField label="Archivado el" value={formatDateTime(study.archived_at)} />}
              </dl>
            </CardContent>
          </Card>
          <Card className="bg-[#0c0c0f] border-[#27272a]">
            <CardHeader><CardTitle className="text-base">Archivos DICOM</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#a1a1aa]">Importación privada, seguimiento de recepción e integridad de archivos.</p>
              <Button asChild size="sm" variant={canUpdateStudy(user, study) ? "default" : "outline"}>
                <Link to={`${RADIOLOGY_ROUTES.studies}/${study.id}/imports${search}`}>
                  <Upload aria-hidden="true" className="mr-2 h-4 w-4" />{canUpdateStudy(user, study) ? "Importar DICOM" : "Consultar importaciones"}
                </Link>
              </Button>
            </CardContent>
          </Card>
          <Card className="overflow-hidden bg-[#0c0c0f] border-[#27272a]">
            <CardHeader className="flex flex-col gap-2 border-b border-[#27272a] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Series CT asociadas</CardTitle>
                <p className="mt-1 text-xs text-[#a1a1aa]">Estado de ingesta y metadatos de cada serie.</p>
              </div>
              <Button variant="outline" size="sm" disabled={series.isFetching} onClick={() => void refreshStudy()}>Actualizar series</Button>
            </CardHeader>
            {series.isFetching || series.isPending ? <StudyLoading label="Consultando series CT…" /> : series.isError ? (
              <CardContent className="p-4">
                <StudyReadError error={series.error} retry={() => void refreshStudy()} label="Reintentar series" />
              </CardContent>
            ) : (
              <>
                {series.data.data.length === 0 ? (
                  <CardContent className="space-y-3 p-8 text-center text-sm text-[#a1a1aa]">
                    <p>{series.data.total === 0 ? "Este estudio aún no tiene series registradas." : "Esta página ya no contiene series."}</p>
                    {page > 1 && <Button variant="outline" onClick={() => setPage(1)}>Volver a la primera página</Button>}
                  </CardContent>
                ) : (
                  <ul className="divide-y divide-[#27272a]" aria-label="Series CT asociadas">
                    {series.data.data.map((item) => (
                      <li key={item.id} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="min-w-0">
                          <p className="break-words font-medium">{item.label ?? "Serie sin etiqueta"}</p>
                          <p className="mt-1 text-xs text-[#a1a1aa]">{item.modality}{item.series_number !== null ? ` · Serie ${item.series_number}` : ""}</p>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-[#a1a1aa]">Ingesta</p>
                          <IngestionStatusBadge status={item.ingestion_status} />
                        </div>
                        <dl className="grid grid-cols-2 gap-3">
                          <DetailField label="Instancias" value={String(item.instance_count)} />
                          <DetailField label="Dimensiones" value={item.rows !== null && item.columns !== null ? `${item.rows} × ${item.columns}` : "No disponibles"} />
                        </dl>
                        <dl><DetailField label="Verificación" value={formatDateTime(item.verified_at, "Pendiente")} /></dl>
                      </li>
                    ))}
                  </ul>
                )}
                {page <= Math.max(1, Math.ceil(series.data.total / size)) && (
                  <PaginationBar
                    page={series.data.page}
                    size={series.data.size}
                    total={series.data.total}
                    itemLabel="series"
                    sizeOptions={[10, 20, 50, 100]}
                    onPageChange={setPage}
                    onSizeChange={(next) => { setSize(next); setPage(1); }}
                  />
                )}
              </>
            )}
          </Card>
          <Alert><AlertDescription>La clasificación DICOM y la visualización de imágenes estarán disponibles en una fase posterior.</AlertDescription></Alert>
        </>
      )}
    </div>
  );
}

export function RadiologistStudyDetailPage() {
  const { studyId = "" } = useParams<{ studyId: string }>();
  const normalizedId = studyId.toLowerCase();
  return <StudyDetail key={normalizedId} studyId={normalizedId} />;
}

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Layers3, RefreshCw, Eye } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { formatDateTime } from "@/lib/formatters";
import { useAIModelDetailQuery, useAIModelVersionsQuery } from "../hooks/useAIModels";
import { AI_VERSION_STATUS_LABELS } from "../utils/aiModels.utils";
import type { AIModelVersionStatus, ListAIModelVersionsParams } from "../types";
import { useAuth } from "@/features/auth/context/AuthContext";
import { canManageAIModels } from "../utils/aiModels.utils";
import { AIModelVersionCreateDialog } from "../components/AIModelVersionCreateDialog";
import { aiModelQueryKeys } from "../hooks/useAIModels";
import {
  ModelStatusBadge,
  RegistryBackLink,
  RegistryError,
  RegistryFields,
  RegistryLoading,
} from "../components/AIRegistryUI";

function ModelVersions({
  modelId,
  canManage,
  setCreateOpen,
}: {
  modelId: string;
  canManage: boolean;
  setCreateOpen: (open: boolean) => void;
}) {
  const [filters, setFilters] = useState<ListAIModelVersionsParams>({ page: 1, size: 10 });
  const [version, setVersion] = useState("");
  const queryClient = useQueryClient();
  const query = useAIModelVersionsQuery(modelId, filters);
  const size = filters.size ?? 10;
  const filtered = Boolean(filters.status || filters.version);
  const reset = () => {
    setVersion("");
    setFilters({ page: 1, size });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          disabled={!canManage}
          onClick={() => setCreateOpen(true)}
          title={canManage ? undefined : "Requiere ADMIN y ai_models:manage"}
        >
          Registrar versión
        </Button>
      </div>
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h2 className="text-lg font-semibold">Versiones del modelo</h2>
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={query.isFetching}
              onClick={() => {
                void queryClient.invalidateQueries({
                  queryKey: aiModelQueryKeys.versions(modelId),
                });
                void queryClient.invalidateQueries({ queryKey: aiModelQueryKeys.details() });
              }}
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Actualizar versiones
            </Button>
          </div>
          <form
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setFilters({ ...filters, page: 1, version: version.trim() || undefined });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="version-number">Versión exacta</Label>
              <Input
                id="version-number"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="1.0.0"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="version-status">Estado de versión</Label>
              <select
                id="version-status"
                className="h-10 w-full rounded-lg border border-[#27272a] bg-[#121215] px-3 text-sm text-[#fafafa]"
                value={filters.status ?? ""}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    page: 1,
                    status: (event.target.value || undefined) as AIModelVersionStatus | undefined,
                  })
                }
              >
                <option value="">Todos</option>
                {Object.entries(AI_VERSION_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Buscar versión</Button>
              <Button type="button" variant="outline" onClick={reset}>
                Limpiar filtros
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      {query.isError ? (
        <RegistryError error={query.error} retry={() => query.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          {query.isPending ? (
            <RegistryLoading label="Cargando versiones..." />
          ) : (
            <>
              {query.data.data.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <Layers3 aria-hidden="true" className="mx-auto h-8 w-8 text-[#a1a1aa]" />
                  <p className="text-sm">
                    {filtered
                      ? "No se encontraron versiones con los filtros aplicados."
                      : "Este modelo todavía no tiene versiones registradas."}
                  </p>
                  {filtered && (
                    <Button size="sm" variant="outline" onClick={reset}>
                      Restablecer filtros
                    </Button>
                  )}
                </div>
              ) : (
                <div
                  className="overflow-x-auto"
                  role="region"
                  aria-label="Tabla de versiones"
                  tabIndex={0}
                >
                  <table role="table" className="block lg:table w-full text-left text-xs">
                    <caption className="sr-only">Versiones del modelo</caption>
                    <thead
                      role="rowgroup"
                      className="sr-only lg:not-sr-only lg:table-header-group bg-[#121215] text-[#a1a1aa]"
                    >
                      <tr>
                        {["Versión", "Etiqueta", "Estado", "Fecha de registro", "Detalle"].map(
                          (heading) => (
                            <th key={heading} scope="col" className="px-4 py-3 font-medium">
                              {heading}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody
                      role="rowgroup"
                      className="block lg:table-row-group divide-y divide-[#27272a]"
                    >
                      {query.data.data.map((item) => (
                        <tr
                          role="row"
                          key={item.id}
                          className="block lg:table-row p-4 lg:p-0 space-y-3 lg:space-y-0 hover:bg-[#121215]"
                        >
                          <th
                            scope="row"
                            role="rowheader"
                            className="block lg:table-cell lg:px-4 lg:py-4 font-mono font-semibold text-[#c4b5fd] break-all"
                          >
                            {item.version}
                          </th>
                          <td
                            role="cell"
                            className="block lg:table-cell lg:px-4 lg:py-4 lg:min-w-36 break-words"
                          >
                            {item.display_label}
                          </td>
                          <td
                            role="cell"
                            className="flex items-center justify-between gap-3 lg:table-cell lg:px-4 lg:py-4"
                          >
                            <span aria-hidden="true" className="lg:hidden text-[#a1a1aa]">
                              Estado
                            </span>
                            <ModelStatusBadge status={item.status} />
                          </td>
                          <td
                            role="cell"
                            className="flex items-center justify-between gap-3 lg:table-cell lg:px-4 lg:py-4 lg:whitespace-nowrap text-[#a1a1aa]"
                          >
                            <span aria-hidden="true" className="lg:hidden">
                              Registro
                            </span>
                            {formatDateTime(item.created_at)}
                          </td>
                          <td role="cell" className="block lg:table-cell lg:px-4 lg:py-4">
                            <Button
                              variant="outline"
                              size="sm"
                              asChild
                              className="gap-2 w-full lg:w-auto"
                            >
                              <Link
                                aria-label={`Ver detalle técnico de versión ${item.version}`}
                                to={`/admin/ai-models/${modelId}/versions/${item.id}`}
                              >
                                <Eye aria-hidden="true" className="h-4 w-4 text-[#a78bfa]" />
                                Ver detalle técnico
                              </Link>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationBar
                page={filters.page ?? 1}
                size={size}
                total={query.data.total}
                itemLabel="versiones"
                onPageChange={(page) => setFilters({ ...filters, page })}
                onSizeChange={(newSize) => setFilters({ ...filters, page: 1, size: newSize })}
              />
            </>
          )}
        </Card>
      )}
    </div>
  );
}

export function AIModelDetailPage() {
  const { modelId = "" } = useParams();
  const { user } = useAuth();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const canManage = canManageAIModels(user);
  const query = useAIModelDetailQuery(modelId);

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <RegistryBackLink to="/admin/ai-models">Volver al directorio de modelos</RegistryBackLink>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Detalle del modelo</h1>
        <p className="mt-1 text-sm text-[#a1a1aa]">
          Información de la familia y sus versiones registradas.
        </p>
      </header>
      {query.isError ? (
        <RegistryError error={query.error} retry={() => query.refetch()} />
      ) : query.isPending ? (
        <Card>
          <RegistryLoading label="Cargando modelo..." />
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold break-words">{query.data.name}</h2>
                  <p className="text-xs text-[#c4b5fd] font-mono mt-1 break-words">
                    {query.data.code}
                  </p>
                </div>
                <ModelStatusBadge status={query.data.status} />
              </div>
              <p className="text-sm text-[#a1a1aa] break-words">
                {query.data.description || "Sin descripción."}
              </p>
              <RegistryFields
                fields={[
                  ["Tipo de tarea", "Segmentación de nódulos pulmonares"],
                  ["Fecha de registro", formatDateTime(query.data.created_at)],
                  ["Última actualización", formatDateTime(query.data.updated_at)],
                ]}
              />
            </CardContent>
          </Card>
          <ModelVersions
            key={modelId}
            modelId={modelId}
            canManage={canManage && query.data.status === "active"}
            setCreateOpen={setCreateOpen}
          />
          <AIModelVersionCreateDialog
            modelId={modelId}
            modelCode={query.data.code}
            open={isCreateOpen && query.data.status === "active"}
            onClose={() => setCreateOpen(false)}
          />
        </>
      )}
    </div>
  );
}

import { useState } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { BrainCircuit, Eye, RefreshCw, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/PaginationBar";
import {
  aiModelQueryKeys,
  useAIModelsListQuery,
  useAIModelVersionsQuery,
} from "../hooks/useAIModels";
import type { AIModelStatus, AITaskType, ListAIModelsParams } from "../types";
import { DefaultModelCard } from "../components/DefaultModelCard";
import { ModelStatusBadge, RegistryError, RegistryLoading } from "../components/AIRegistryUI";
import { AIModelCreateDialog } from "../components/AIModelCreateDialog";
import { canAccessAIModelRegistry, canManageAIModels } from "../utils/aiModels.utils";

function VersionCount({ modelId }: { modelId: string }) {
  const query = useAIModelVersionsQuery(modelId, { page: 1, size: 1 });
  if (query.isError) return <span className="text-[#a1a1aa]">No disponible</span>;
  if (query.isPending)
    return (
      <span role="status" className="text-[#a1a1aa]">
        Consultando…
      </span>
    );
  return <span className="font-mono">{query.data.total}</span>;
}

const selectClass =
  "h-10 w-full rounded-lg border border-[#27272a] bg-[#121215] px-3 text-sm text-[#fafafa]";

export function AIModelsDirectoryPage() {
  const { user } = useAuth();
  if (!canAccessAIModelRegistry(user)) {
    return (
      <div className="flex flex-col gap-5 w-full min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">Modelos IA</h1>
        <DefaultModelCard readOnly />
      </div>
    );
  }
  return <AIModelsAdminDirectory />;
}

function AIModelsAdminDirectory() {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<ListAIModelsParams>({ page: 1, size: 10 });
  const [code, setCode] = useState("");
  const query = useAIModelsListQuery(filters);
  const { user } = useAuth();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const filtered = Boolean(filters.code || filters.status || filters.task_type);
  const page = filters.page ?? 1;
  const size = filters.size ?? 10;
  const reset = () => {
    setCode("");
    setFilters({ page: 1, size });
  };

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      <nav
        aria-label="Ruta de navegación"
        className="flex items-center gap-2 text-xs text-[#a1a1aa] font-mono"
      >
        <Link to="/admin" className="hover:text-[#c4b5fd]">
          Administración
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-[#c4b5fd]">
          Modelos IA
        </span>
      </nav>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-xl bg-[#18181b] border border-[#27272a] text-[#a78bfa]">
            <BrainCircuit aria-hidden="true" className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Modelos IA</h1>
            <p className="mt-1 text-sm text-[#a1a1aa]">
              Directorio de familias y versiones del registro de modelos.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageAIModels(user) && (
            <Button onClick={() => setIsCreateOpen(true)}>Registrar modelo</Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={query.isFetching}
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: aiModelQueryKeys.lists() });
              void queryClient.invalidateQueries({ queryKey: aiModelQueryKeys.details() });
            }}
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            Actualizar directorio
          </Button>
        </div>
      </header>
      <DefaultModelCard />
      <Card>
        <CardContent className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold mb-4">Catálogo de modelos</h2>
          <form
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setFilters({ ...filters, code: code.trim() || undefined, page: 1 });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="model-code">Código exacto</Label>
              <Input
                id="model-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Código del modelo"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="model-task">Tipo de tarea</Label>
              <select
                id="model-task"
                className={selectClass}
                value={filters.task_type ?? ""}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    page: 1,
                    task_type: (event.target.value || undefined) as AITaskType | undefined,
                  })
                }
              >
                <option value="">Todas</option>
                <option value="lung_nodule_segmentation">Segmentación de nódulos pulmonares</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="model-status">Estado del modelo</Label>
              <select
                id="model-status"
                className={selectClass}
                value={filters.status ?? ""}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    page: 1,
                    status: (event.target.value || undefined) as AIModelStatus | undefined,
                  })
                }
              >
                <option value="">Todos</option>
                <option value="active">Activo</option>
                <option value="retired">Retirado</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="gap-2">
                <Search aria-hidden="true" className="h-4 w-4" />
                Buscar
              </Button>
              <Button type="button" variant="outline" onClick={reset}>
                Limpiar filtros
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <AIModelCreateDialog open={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
      {query.isError ? (
        <RegistryError error={query.error} retry={() => query.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          {query.isPending ? (
            <RegistryLoading label="Cargando directorio de modelos..." />
          ) : (
            <>
              {query.data.data.length === 0 ? (
                <div className="p-10 flex flex-col items-center text-center gap-3">
                  <BrainCircuit aria-hidden="true" className="h-9 w-9 text-[#a1a1aa]" />
                  <p className="text-sm font-semibold">
                    {filtered
                      ? "No se encontraron modelos con los filtros aplicados."
                      : "No hay modelos IA registrados."}
                  </p>
                  {filtered && (
                    <Button variant="outline" size="sm" onClick={reset}>
                      Restablecer filtros
                    </Button>
                  )}
                </div>
              ) : (
                <div
                  className="overflow-x-auto"
                  role="region"
                  aria-label="Tabla de modelos registrados"
                  tabIndex={0}
                >
                  <table role="table" className="block lg:table w-full text-left text-xs">
                    <caption className="sr-only">Modelos registrados</caption>
                    <thead
                      role="rowgroup"
                      className="sr-only lg:not-sr-only lg:table-header-group bg-[#121215] text-[#a1a1aa]"
                    >
                      <tr>
                        {[
                          "Nombre",
                          "Código",
                          "Tipo de tarea",
                          "Estado",
                          "Versiones",
                          "Detalle",
                        ].map((heading) => (
                          <th key={heading} scope="col" className="px-4 py-3 font-medium">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody
                      role="rowgroup"
                      className="block lg:table-row-group divide-y divide-[#27272a]"
                    >
                      {query.data.data.map((model) => (
                        <tr
                          role="row"
                          key={model.id}
                          className="block lg:table-row p-4 lg:p-0 space-y-3 lg:space-y-0 hover:bg-[#121215]"
                        >
                          <th
                            scope="row"
                            role="rowheader"
                            className="block lg:table-cell lg:px-4 lg:py-4 font-semibold min-w-0 lg:min-w-36 break-words"
                          >
                            {model.name}
                          </th>
                          <td
                            role="cell"
                            className="flex gap-3 justify-between lg:table-cell lg:px-4 lg:py-4 font-mono text-[#c4b5fd] break-all"
                          >
                            <span aria-hidden="true" className="lg:hidden font-sans text-[#a1a1aa]">
                              Código
                            </span>
                            {model.code}
                          </td>
                          <td
                            role="cell"
                            className="block lg:table-cell lg:px-4 lg:py-4 lg:min-w-36 text-[#a1a1aa]"
                          >
                            Segmentación de nódulos pulmonares
                          </td>
                          <td
                            role="cell"
                            className="flex items-center justify-between gap-3 lg:table-cell lg:px-4 lg:py-4"
                          >
                            <span aria-hidden="true" className="lg:hidden text-[#a1a1aa]">
                              Estado
                            </span>
                            <ModelStatusBadge status={model.status} />
                          </td>
                          <td
                            role="cell"
                            className="flex items-center justify-between gap-3 lg:table-cell lg:px-4 lg:py-4"
                          >
                            <span aria-hidden="true" className="lg:hidden text-[#a1a1aa]">
                              Versiones
                            </span>
                            <VersionCount modelId={model.id} />
                          </td>
                          <td role="cell" className="block lg:table-cell lg:px-4 lg:py-4">
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="gap-2 w-full lg:w-auto"
                            >
                              <Link
                                aria-label={`Ver detalle de ${model.name}`}
                                to={`/admin/ai-models/${model.id}`}
                              >
                                <Eye aria-hidden="true" className="h-4 w-4 text-[#a78bfa]" />
                                Ver detalle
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
                page={page}
                size={size}
                total={query.data.total}
                itemLabel="modelos"
                onPageChange={(newPage) => setFilters({ ...filters, page: newPage })}
                onSizeChange={(newSize) => setFilters({ ...filters, page: 1, size: newSize })}
              />
            </>
          )}
        </Card>
      )}
    </div>
  );
}

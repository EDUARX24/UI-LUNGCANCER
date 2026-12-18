import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/PaginationBar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { extractApiError } from "@/lib/api/errors";
import {
  useAIDefaultModelQuery,
  useAIModelsListQuery,
  useAIModelVersionsQuery,
  useSetAIDefaultModelMutation,
} from "../hooks/useAIModels";
import type { AIDefaultModelChangeRequest } from "../types";
import { canSelectAIDefaultVersion, formatAIModelErrorMessage } from "../utils/aiModels.utils";
import { RegistryError, RegistryLoading } from "./AIRegistryUI";

const taskType = "lung_nodule_segmentation";
const pageSize = 20;
const selectClass = "h-10 w-full rounded-lg border border-[#27272a] bg-[#121215] px-3 text-sm text-[#fafafa] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]";

interface DefaultModelSelectionProps {
  currentQuery: ReturnType<typeof useAIDefaultModelQuery>;
  onClose: () => void;
}

export function DefaultModelSelection({ currentQuery, onClose }: DefaultModelSelectionProps) {
  const [modelPage, setModelPage] = useState(1);
  const [versionPage, setVersionPage] = useState(1);
  const [modelId, setModelId] = useState("");
  const [versionId, setVersionId] = useState("");
  const [confirmation, setConfirmation] = useState<AIDefaultModelChangeRequest | null>(null);
  const mutation = useSetAIDefaultModelMutation();
  const modelsQuery = useAIModelsListQuery({ page: modelPage, size: pageSize, task_type: taskType, status: "active" }, { staleTime: 0 });
  const models = modelsQuery.data?.data.filter((model) => model.status === "active" && model.task_type === taskType) ?? [];
  const model = models.find((item) => item.id === modelId);
  const versionsQuery = useAIModelVersionsQuery(model?.id ?? "", { page: versionPage, size: pageSize, status: "available" }, { staleTime: 0 });
  const versions = versionsQuery.data?.data.filter((version) => model && canSelectAIDefaultVersion(model, version)) ?? [];
  const version = versions.find((item) => item.id === versionId);
  const current = currentQuery.data;
  const revision = current?.revision ?? 0;
  const busy = mutation.isPending;
  const errorStatus = mutation.isError ? extractApiError(mutation.error).status : undefined;
  const conflict = errorStatus === 409;
  const ready = currentQuery.isSuccess && !currentQuery.isFetching && Number.isSafeInteger(revision) && revision >= 0 &&
    modelsQuery.isSuccess && !modelsQuery.isFetching && versionsQuery.isSuccess && !versionsQuery.isFetching;
  const canSelect = ready && Boolean(version) && versionId !== current?.model_version_id;
  const canConfirm = canSelect && confirmation?.expected_revision === revision && confirmation.model_version_id === versionId;

  const changeModelPage = (page: number) => {
    setModelPage(page);
    setModelId("");
    setVersionPage(1);
    setVersionId("");
  };
  const changeVersionPage = (page: number) => {
    setVersionPage(page);
    setVersionId("");
  };

  return (
    <section className="space-y-4 rounded-xl border border-[#27272a] bg-[#09090b] p-4" aria-label="Selección de modelo predeterminado">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Seleccionar versión predeterminada</h3>
          <p className="mt-1 text-xs text-[#a1a1aa]">Solo se muestran versiones disponibles con verificación de almacenamiento y ejecución válida.</p>
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>Cerrar selección</Button>
      </div>
      {mutation.isSuccess && (
        <p role="status" className="text-sm text-emerald-300">Modelo predeterminado actualizado correctamente.</p>
      )}
      {mutation.isError && (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-sm text-amber-200">
          {conflict
            ? "Conflicto de configuración (409). El modelo predeterminado o la elegibilidad de la versión pudo cambiar. Revisa la información actualizada y selecciona una versión de nuevo."
            : errorStatus === 403
            ? "No tienes permiso para cambiar el modelo predeterminado."
            : formatAIModelErrorMessage(mutation.error, "No se pudo actualizar el modelo predeterminado.")}
        </p>
      )}
      {currentQuery.isError && <p role="status" className="text-sm text-amber-200">Reintenta la consulta del modelo predeterminado antes de continuar.</p>}
      <fieldset disabled={busy} className="space-y-4">
        {modelsQuery.isError ? (
          <RegistryError error={modelsQuery.error} retry={() => void modelsQuery.refetch()} label="Reintentar familias" />
        ) : modelsQuery.isPending ? (
          <RegistryLoading label="Consultando familias activas..." />
        ) : (
          <div className="space-y-2">
            <Label htmlFor="default-model-family">Familia de modelos</Label>
            <select id="default-model-family" className={selectClass} value={model?.id ?? ""}
              disabled={modelsQuery.isFetching || models.length === 0}
              onChange={(event) => {
                setModelId(event.target.value);
                setVersionPage(1);
                setVersionId("");
              }}>
              <option value="">Selecciona una familia</option>
              {models.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
            </select>
            {models.length === 0 && <p className="text-sm text-[#a1a1aa]">{modelsQuery.data.total === 0 ? "No hay familias activas para esta tarea." : "No hay familias activas en esta página."}</p>}
            {modelPage > Math.max(1, Math.ceil(modelsQuery.data.total / pageSize)) ? (
              <Button variant="outline" size="sm" onClick={() => changeModelPage(1)}>Volver a la primera página de familias</Button>
            ) : modelsQuery.data.total > pageSize && (
              <div role="group" aria-label="Paginación de familias">
                <PaginationBar page={modelPage} size={pageSize} total={modelsQuery.data.total} itemLabel="familias"
                  onPageChange={changeModelPage} />
              </div>
            )}
          </div>
        )}
        {model && (
          versionsQuery.isError ? (
            <RegistryError error={versionsQuery.error} retry={() => void versionsQuery.refetch()} label="Reintentar versiones" />
          ) : versionsQuery.isPending ? (
            <RegistryLoading label="Consultando versiones disponibles..." />
          ) : (
            <div className="space-y-2">
              <Label htmlFor="default-model-version">Versión disponible</Label>
              <select id="default-model-version" className={selectClass} value={version?.id ?? ""}
                disabled={versionsQuery.isFetching || versions.length === 0}
                onChange={(event) => setVersionId(event.target.value)}>
                <option value="">Selecciona una versión</option>
                {versions.map((item) => (
                  <option key={item.id} value={item.id} disabled={item.id === current?.model_version_id}>
                    {item.display_label} · v{item.version}{item.id === current?.model_version_id ? " (Predeterminada actual)" : ""}
                  </option>
                ))}
              </select>
              {versions.length === 0 && <p className="text-sm text-[#a1a1aa]">No hay versiones elegibles en esta página.</p>}
              {versionPage > Math.max(1, Math.ceil(versionsQuery.data.total / pageSize)) ? (
                <Button variant="outline" size="sm" onClick={() => changeVersionPage(1)}>Volver a la primera página de versiones</Button>
              ) : versionsQuery.data.total > pageSize && (
                <div role="group" aria-label="Paginación de versiones">
                  <PaginationBar page={versionPage} size={pageSize} total={versionsQuery.data.total} itemLabel="versiones disponibles"
                    onPageChange={changeVersionPage} />
                </div>
              )}
            </div>
          )
        )}
        <Button className="w-full sm:w-auto" disabled={!canSelect || busy} onClick={() => {
          if (!canSelect) return;
          mutation.reset();
          setConfirmation({ task_type: taskType, model_version_id: versionId, expected_revision: revision });
        }}>Definir como predeterminada</Button>
      </fieldset>
      <AlertDialog open={confirmation !== null} onOpenChange={(open) => {
        if (!open && !busy) setConfirmation(null);
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar modelo predeterminado</AlertDialogTitle>
            <AlertDialogDescription>
              {current ? `Modelo actual: ${current.model_name} · v${current.version}.` : "Todavía no hay un modelo predeterminado."}
              {" "}Modelo seleccionado: {model?.name} · v{version?.version}. Revisión esperada: {confirmation?.expected_revision}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!canConfirm && !busy && <p role="status" className="text-sm text-amber-200">La información cambió o está pendiente de actualización. Cierra la confirmación y vuelve a revisar la selección.</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={busy || !canConfirm} onClick={() => {
              if (!confirmation || !canConfirm || busy) return;
              void mutation.mutateAsync(confirmation).then(() => {
                setConfirmation(null);
                setVersionId("");
              }).catch((error: unknown) => {
                setConfirmation(null);
                if (extractApiError(error).status === 409) setVersionId("");
              });
            }}>
              {busy && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar cambio
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

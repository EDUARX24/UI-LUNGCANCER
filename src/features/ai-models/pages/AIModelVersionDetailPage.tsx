import { useParams } from "react-router-dom";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/formatters";
import {
  useAIModelDetailQuery,
  useAIModelVersionDetailQuery,
  useVerifyAIModelVersionMutation,
  useChangeAIModelVersionStatusMutation,
  useAIDefaultModelQuery,
} from "../hooks/useAIModels";
import {
  canRetireAIModelVersion,
  canManageAIModels,
  canVerifyAIModelVersion,
  canActivateAIModelVersion,
  getAIModelVersionTransitions,
  formatAIModelErrorMessage,
} from "../utils/aiModels.utils";
import { useAuth } from "@/features/auth/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Loader2 } from "lucide-react";
import {
  ModelStatusBadge,
  RegistryBackLink,
  RegistryError,
  RegistryFields,
  RegistryLoading,
} from "../components/AIRegistryUI";

const verificationLabels: Record<string, string> = {
  pending: "Pendiente",
  storage_verified: "Almacenamiento verificado",
  runtime_verified: "Ejecución verificada",
  failed: "Verificación fallida",
};

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function booleanLabel(value: boolean | undefined): string {
  return value === undefined ? "No informado" : value ? "Sí" : "No";
}

function manifestPair(value: unknown): string | undefined {
  return Array.isArray(value) && value.length === 2 && value.every((item) => numberValue(item) !== undefined)
    ? `${value[0]} × ${value[1]}` : undefined;
}

function manifestWindows(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((window) => {
    if (!window || typeof window.id !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(window.id) || numberValue(window.center) === undefined || numberValue(window.width) === undefined) return [];
    return [`${window.id}: C ${window.center}, A ${window.width} HU`];
  }).join(" · ");
}

function manifestChannels(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((channel) => {
    if (!channel || typeof channel.window_id !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(channel.window_id) || numberValue(channel.slice_offset) === undefined) return [];
    return [`z${channel.slice_offset === 0 ? "" : channel.slice_offset > 0 ? `+${channel.slice_offset}` : channel.slice_offset}/${channel.window_id}`];
  }).join(" · ");
}

function huWindow(value: unknown): string | undefined {
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((item) => numberValue(item) !== undefined)
  ) {
    return `${value[0]} a ${value[1]} HU`;
  }
}

export function AIModelVersionDetailPage() {
  const { modelId = "", versionId = "" } = useParams();
  const { user } = useAuth();
  const canManage = canManageAIModels(user);
  const query = useAIModelVersionDetailQuery(modelId, versionId);
  const modelQuery = useAIModelDetailQuery(modelId, { enabled: canManage });
  const defaultQuery = useAIDefaultModelQuery(undefined, { enabled: canManage });
  const verify = useVerifyAIModelVersionMutation(modelId, versionId);
  const changeStatus = useChangeAIModelVersionStatusMutation(modelId, versionId);
  const [confirmStatus, setConfirmStatus] = useState<"verified" | "available" | "retired" | null>(null);
  const [confirmVerification, setConfirmVerification] = useState(false);
  const [reason, setReason] = useState("");
  const version = query.data;
  const modelActive = modelQuery.data?.status === "active" && !modelQuery.isError && !modelQuery.isFetching;
  const canVerify = Boolean(version && modelActive && canVerifyAIModelVersion(version));
  const canActivate = Boolean(version && modelActive && canActivateAIModelVersion(version));
  const canRemoveAvailability = Boolean(
    version && !defaultQuery.isPending && !defaultQuery.isError && !defaultQuery.isFetching &&
    canRetireAIModelVersion(version.id, defaultQuery.data?.model_version_id ?? null)
  );
  const busy = verify.isPending || changeStatus.isPending || query.isFetching;

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <RegistryBackLink to={`/admin/ai-models/${modelId}`}>
        Volver al detalle del modelo
      </RegistryBackLink>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Detalle técnico de versión</h1>
        <p className="mt-1 text-sm text-[#a1a1aa]">
          Configuración, compatibilidad y verificación registradas.
        </p>
      </header>
      {query.isError ? (
        <RegistryError error={query.error} retry={() => query.refetch()} />
      ) : query.isPending || !version ? (
        <Card>
          <RegistryLoading label="Cargando detalle técnico..." />
        </Card>
      ) : (
        <>
          {canManage && (
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold">Administrar versión</h2>
                <div className="flex flex-wrap gap-2">
                  {canVerify && (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        verify.reset();
                        setConfirmVerification(true);
                      }}
                    >
                      Verificar checkpoint
                    </Button>
                  )}
                  {getAIModelVersionTransitions(version.status)
                    .filter(
                      (status): status is "verified" | "available" | "retired" =>
                        status !== "registered" && !(status === "verified" && version.status === "registered")
                    )
                    .map((status) => {
                      const isDefault = defaultQuery.data?.model_version_id === version.id;
                      const disabled =
                        status === "available" ? !canActivate : !canRemoveAvailability;
                      return (
                        <Button
                          key={status}
                          variant={status === "retired" ? "destructive" : "outline"}
                          disabled={disabled || busy}
                          onClick={() => {
                            changeStatus.reset();
                            setReason("");
                            setConfirmStatus(status);
                          }}
                        >
                          {status === "available"
                            ? "Activar versión"
                            : status === "retired"
                            ? isDefault
                              ? "No se puede retirar: es predeterminada"
                              : "Retirar versión"
                            : "Desactivar versión"}
                        </Button>
                      );
                    })}
                </div>
                {canActivate && (
                  <p role="status" className="text-sm text-emerald-300">
                    Checkpoint y ejecución verificados. Ya puedes activar la versión.
                  </p>
                )}
                {verify.isSuccess && !canActivate && version.verification_status === "storage_verified" && (
                  <p role="status" className="text-sm text-amber-200">
                    Almacenamiento verificado. La verificación de ejecución aún está pendiente.
                  </p>
                )}
                {defaultQuery.isError && (
                  <div role="status" className="text-sm text-amber-200">
                    No se pudo comprobar el modelo predeterminado. El retiro y la desactivación permanecen bloqueados.
                    <Button variant="outline" size="sm" className="ml-2" onClick={() => void defaultQuery.refetch()}>
                      Reintentar comprobación
                    </Button>
                  </div>
                )}
                {modelQuery.isError && (
                  <div role="status" className="text-sm text-amber-200">
                    No se pudo comprobar el estado de la familia.
                    <Button variant="outline" size="sm" className="ml-2" onClick={() => void modelQuery.refetch()}>
                      Reintentar consulta
                    </Button>
                  </div>
                )}
                {(verify.isError || changeStatus.isError) && (
                  <div role="alert" className="text-sm text-red-300">
                    {formatAIModelErrorMessage(
                      verify.error ?? changeStatus.error,
                      "No se pudo completar la operación. Comprueba el estado del artefacto y vuelve a intentarlo."
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
          <AlertDialog
            open={canManage && confirmStatus !== null}
            onOpenChange={(open) => {
              if (!open && !changeStatus.isPending) setConfirmStatus(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirmStatus === "available" ? "Activar esta versión" : confirmStatus === "verified" ? "Desactivar esta versión" : "Retirar esta versión"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirmStatus === "available"
                    ? "Confirma la activación. La API exige verificación runtime y verificación del artefacto."
                    : confirmStatus === "verified" ? "La versión volverá al estado verificado." : "Confirma el retiro de esta versión del registro."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {confirmStatus === "retired" && (
                <div className="space-y-2">
                  <Label htmlFor="retirement-reason">Motivo del retiro (opcional)</Label>
                  <Input
                    id="retirement-reason"
                    value={reason}
                    maxLength={1000}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </div>
              )}
              {changeStatus.isError && <p role="alert" className="text-sm text-red-300">{formatAIModelErrorMessage(changeStatus.error, "No se pudo cambiar el estado.")}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={changeStatus.isPending}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  variant={confirmStatus === "retired" ? "destructive" : "default"}
                  disabled={
                    busy || !confirmStatus ||
                    !getAIModelVersionTransitions(version.status).includes(confirmStatus) ||
                    (confirmStatus === "available" ? !canActivate : !canRemoveAvailability)
                  }
                  onClick={(event) => {
                    event.preventDefault();
                    if (!confirmStatus) return;
                    void changeStatus
                      .mutateAsync({
                        status: confirmStatus,
                        ...(confirmStatus === "retired" && reason.trim()
                          ? { reason: reason.trim() }
                          : {}),
                      })
                      .then(() => {
                        setConfirmStatus(null);
                        setReason("");
                      })
                      .catch(() => {
                        void query.refetch();
                        if (defaultQuery.isSuccess) void defaultQuery.refetch();
                      });
                  }}
                >
                  {changeStatus.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirmar
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog open={canManage && confirmVerification} onOpenChange={(open) => {
            if (!open && !verify.isPending) setConfirmVerification(false);
          }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Verificar checkpoint</AlertDialogTitle>
                <AlertDialogDescription>La API comprobará el artefacto privado, cargará el checkpoint y probará la ejecución del modelo. Esta operación puede tardar varios minutos.</AlertDialogDescription>
              </AlertDialogHeader>
              {verify.isError && <p role="alert" className="text-sm text-red-300">{formatAIModelErrorMessage(verify.error, "No se pudo verificar el checkpoint.")}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={verify.isPending}>Cancelar</AlertDialogCancel>
                <AlertDialogAction disabled={busy || !canVerify} onClick={(event) => {
                  event.preventDefault();
                  void verify.mutateAsync().then(() => {
                    setConfirmVerification(false);
                  }).catch(() => { void query.refetch(); });
                }}>{verify.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar verificación</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Card>
            <CardContent className="p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold break-words">{version.display_label}</h2>
                  <p className="mt-1 text-xs text-[#c4b5fd] font-mono">Versión {version.version}</p>
                </div>
                <ModelStatusBadge status={version.status} />
              </div>
              <RegistryFields
                fields={[
                  ["Registro", formatDateTime(version.created_at)],
                  ["Actualización", formatDateTime(version.updated_at)],
                  ["Activación", formatDateTime(version.activated_at, "Sin activar")],
                  ["Retiro", formatDateTime(version.retired_at, "Sin retirar")],
                ]}
              />
            </CardContent>
          </Card>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold">Arquitectura y canales</h2>
                <RegistryFields
                  fields={[
                    ["Arquitectura", version.architecture_key],
                    [
                      "Clase",
                      version.architecture_config.class === "UNet2D" ? "UNet2D" : undefined,
                    ],
                    ["Canales de entrada", version.in_channels],
                    ["Canales de salida", version.out_channels],
                    ["Canales base", version.base_channels],
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold">Dimensiones de entrada</h2>
                <RegistryFields
                  fields={[
                    ["Dimensiones", numberValue(version.input_dimensions.ndim)],
                    ["Altura mínima", numberValue(version.input_dimensions.min_height)],
                    ["Anchura mínima", numberValue(version.input_dimensions.min_width)],
                    [
                      "Altura recomendada",
                      numberValue(version.input_dimensions.recommended_height),
                    ],
                    [
                      "Anchura recomendada",
                      numberValue(version.input_dimensions.recommended_width),
                    ],
                    [
                      "Factor de divisibilidad",
                      numberValue(version.input_dimensions.divisibility_factor),
                    ],
                    [
                      "Contexto de canales",
                      version.input_dimensions.channel_context ===
                      "6_adjacent_or_multiwindow_slices"
                        ? "6 canales (contexto heredado sin detalle)"
                        : undefined,
                    ],
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold">Pipeline de segmentación</h2>
                <RegistryFields
                  fields={[
                    ["Preprocesamiento", version.preprocessing_pipeline],
                    ["Ventana HU", huWindow(version.pipeline_config.hu_window)],
                    ...(version.pipeline_config.schema_version === 2 ? [
                      ["Esquema de configuración", "2"],
                      ["Motor", version.pipeline_config.engine_key === "unet2d_ct_windowed_v1" ? "unet2d_ct_windowed_v1" : undefined],
                      ["Ventanas HU", manifestWindows(version.pipeline_config.hu_windows)],
                      ["Orden de canales", manifestChannels(version.pipeline_config.channel_order)],
                      ["Parche", manifestPair(version.pipeline_config.patch_size)],
                      ["Stride", manifestPair(version.pipeline_config.stride)],
                      ["Forma de entrada exacta", manifestPair(version.input_dimensions.required_shape)],
                      ["Reconstrucción", "Media ponderada Hann · piso 0.05 · cobertura completa"],
                    ] as const : []),
                    [
                      "Normalización",
                      version.pipeline_config.normalization === "min_max_0_1"
                        ? "Min-max (0–1)"
                        : version.pipeline_config.normalization === "clip_window_min_max_0_1" ? "Recorte por ventana y normalización 0–1" : undefined,
                    ],
                    [
                      "Posprocesamiento",
                      version.pipeline_config.postprocessing === "sigmoid_binary_threshold"
                        ? "Sigmoide con umbral binario"
                        : version.pipeline_config.postprocessing === "sigmoid_weighted_mean_gte_threshold" ? "Sigmoide, promedio ponderado y umbral ≥" : undefined,
                    ],
                    ["Umbral predeterminado", version.default_threshold],
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold">Compatibilidad y verificación</h2>
                <RegistryFields
                  fields={[
                    ["Framework", version.compatibility.framework],
                    ["Modalidad", version.compatibility.modalities.join(", ")],
                    ["CPU compatible", booleanLabel(version.compatibility.supports_cpu)],
                    ["GPU compatible", booleanLabel(version.compatibility.supports_gpu)],
                    [
                      "Estado de verificación",
                      verificationLabels[version.verification_status] ?? "No reconocido",
                    ],
                    ["Verificado el", formatDateTime(version.verified_at, "Sin verificar")],
                    [
                      "Almacenamiento verificado",
                      booleanLabel(version.verification_summary?.storage_verified),
                    ],
                    [
                      "Ejecución verificada",
                      booleanLabel(version.verification_summary?.runtime_verified),
                    ],
                  ]}
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

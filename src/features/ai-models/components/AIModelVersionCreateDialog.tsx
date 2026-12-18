import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFieldArray, type DefaultValues, type FieldErrors, type FieldPath } from "react-hook-form";
import { AlertCircle, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useDialogAccessibility } from "@/lib/hooks/useDialogAccessibility";
import { useQueryClient } from "@tanstack/react-query";
import { aiModelQueryKeys, useAIRegistryCapabilitiesQuery, useCreateAIModelVersionMutation } from "../hooks/useAIModels";
import { aiModelsService } from "../services/aiModels.service";
import { canManageAIModels, formatAIModelErrorMessage } from "../utils/aiModels.utils";
import { aiModelVersionIdentitySchema } from "../schemas/aiModel.schemas";
import { createWindowedVersionSchema, serializeWindowedVersion, windowedInferenceSchema, type WindowedVersionFormValues } from "../schemas/aiModelWindowed.schemas";

const defaults: DefaultValues<WindowedVersionFormValues> = {
  version: "",
  display_label: "",
  architecture_key: "unet2d",
  preprocessing_pipeline: "unet2d_ct_windowed_v2",
  slice_count: 3,
  hu_windows: [{ id: "lung" }, { id: "mediastinum" }],
  require_exact_shape: false,
  artifact_format: "state_dict_pt",
  min_pytorch_version: "",
  min_worker_version: "",
  supports_cpu: false,
  supports_gpu: false,
  object_key: "",
  sha256: "",
};

type VersionField = FieldPath<WindowedVersionFormValues>;

const steps: { title: string; fields: (keyof WindowedVersionFormValues)[] }[] = [
  {
    title: "Identificación y arquitectura",
    fields: ["version", "display_label", "architecture_key", "base_channels"],
  },
  {
    title: "Configuración e inferencia",
    fields: [
      "min_height", "min_width", "recommended_height", "recommended_width", "require_exact_shape",
      "preprocessing_pipeline", "slice_count", "hu_windows", "patch_height", "patch_width", "stride_height", "stride_width", "default_threshold",
      "supports_cpu", "supports_gpu", "min_pytorch_version", "min_worker_version",
    ],
  },
  {
    title: "Artefacto y revisión",
    fields: ["artifact_format", "size_bytes", "sha256", "object_key"],
  },
];

const MAX_CHECKPOINT_BYTES = 2147483648;

async function computeFileSha256(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Tu navegador no soporta el cálculo de SHA-256.");
  }
  const buffer =
    typeof file.arrayBuffer === "function"
      ? await file.arrayBuffer()
      : await new Response(file).arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(buffer));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function collectErrorMessages(errors: FieldErrors<WindowedVersionFormValues>): string[] {
  const messages: string[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if ("message" in node && typeof (node as { message?: unknown }).message === "string") {
      const msg = (node as { message: string }).message.trim();
      if (msg && !messages.includes(msg)) messages.push(msg);
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "ref" || key === "type" || key === "message") continue;
      visit(value);
    }
  };
  visit(errors);
  return messages;
}

function notifyValidationIssues(messages: string[]) {
  if (messages.length === 0) {
    toast.error("Faltan datos obligatorios en el formulario.");
    return;
  }
  const preview = messages.slice(0, 3).join(" · ");
  const extra = messages.length > 3 ? ` (+${messages.length - 3} más)` : "";
  toast.error("Faltan datos o hay valores inválidos", {
    description: `${preview}${extra}`,
  });
}

export function AIModelVersionCreateDialog({
  modelId,
  modelCode,
  open,
  onClose,
}: {
  modelId: string;
  modelCode: string;
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const visible = open && canManageAIModels(user);
  const queryClient = useQueryClient();
  const mutation = useCreateAIModelVersionMutation(modelId);
  const capabilities = useAIRegistryCapabilitiesQuery({ enabled: visible });
  const profile = capabilities.data?.registration_profiles?.find((item) => item.architecture_key === "unet2d" && item.preprocessing_pipeline === "unet2d_ct_windowed_v2" && item.schema_version === 2 && item.engine_key === "unet2d_ct_windowed_v1" && item.artifact_formats.includes("state_dict_pt"));
  const resetMutation = mutation.reset;
  const form = useForm<WindowedVersionFormValues>({
    resolver: zodResolver(createWindowedVersionSchema(modelCode)),
    defaultValues: defaults,
    shouldUnregister: false,
    shouldFocusError: false,
  });
  const windows = useFieldArray({ control: form.control, name: "hu_windows", keyName: "fieldKey" });
  const { reset } = form;
  const [step, setStep] = useState(0);
  const [hashing, setHashing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedExt, setSelectedExt] = useState<"pt" | "pth" | null>(null);
  const [uploadedObjectKey, setUploadedObjectKey] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<VersionField | null>(null);
  const values = form.watch();
  const channelCount = Number.isInteger(values.slice_count) && values.slice_count > 0 && values.slice_count <= 31 ? values.slice_count * (values.hu_windows?.length ?? 0) : 0;
  const errors = form.formState.errors;
  const busy = form.formState.isSubmitting || mutation.isPending || hashing || uploading;
  const lastStep = step === steps.length - 1;

  useEffect(() => {
    if (!visible) {
      reset(defaults);
      resetMutation();
      setStep(0);
      setHashing(false);
      setUploading(false);
      setUploadProgress(null);
      setUploadError(null);
      setSelectedFile(null);
      setSelectedExt(null);
      setUploadedObjectKey(null);
      pendingFocus.current = null;
    }
  }, [visible, reset, resetMutation]);

  useEffect(() => {
    if (!visible) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
    };
  }, [visible]);

  useDialogAccessibility({
    open: visible,
    onClose,
    containerRef: dialogRef,
    initialFocusRef: headingRef,
    preventClose: busy,
  });

  useEffect(() => {
    if (!visible) return;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    if (!pendingFocus.current) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [step, visible]);

  useEffect(() => {
    if (!visible || busy || !pendingFocus.current) return;
    // Wait for the invalid step to mount and the fieldset to be enabled.
    dialogRef.current?.querySelector<HTMLElement>(`[name="${pendingFocus.current}"]`)?.focus();
    pendingFocus.current = null;
  });

  useEffect(() => {
    if ((mutation.isError || uploadError) && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [mutation.isError, uploadError]);

  useEffect(() => {
    if (visible && busy) headingRef.current?.focus({ preventScroll: true });
  }, [visible, busy]);

  if (!visible) return null;

  const input = (name: VersionField, label: string, type = "text", readOnly = false) => {
    const hasError = Boolean(form.getFieldState(name, form.formState).error);
    return (
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`version-${name}`}>{label}</Label>
        <Input
          id={`version-${name}`}
          className="aria-[invalid=true]:border-red-500/70"
          type={type}
          step={type === "number" ? "any" : undefined}
          readOnly={readOnly}
          {...form.register(name, type === "number" ? { valueAsNumber: true } : undefined)}
          aria-invalid={hasError}
        />
      </div>
    );
  };

  const fixedInput = (id: string, label: string, value: string) => (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} readOnly />
    </div>
  );

  const focusError = (field: VersionField, targetStep: number) => {
    pendingFocus.current = field;
    setStep(targetStep);
  };

  const advance = () => {
    form.clearErrors();
    const schema = step === 0 ? aiModelVersionIdentitySchema : windowedInferenceSchema;
    const result = schema.safeParse(form.getValues());
    if (result.success) {
      setStep((current) => current + 1);
      return;
    }

    const reported = new Set<string>();
    const messages: string[] = [];
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (issue.message && !messages.includes(issue.message)) {
        messages.push(issue.message);
      }
      if (reported.has(path)) continue;
      reported.add(path);
      form.setError(path as VersionField, { type: issue.code, message: issue.message });
    }
    notifyValidationIssues(messages);
    const firstField = steps[step].fields.find((field) =>
      result.error.issues.some((issue) => issue.path[0] === field)
    );
    if (firstField) {
      const issue = result.error.issues.find((item) => item.path[0] === firstField);
      focusError((issue?.path.join(".") ?? firstField) as VersionField, step);
    }
  };

  const submitVersion = async (data: WindowedVersionFormValues) => {
    if (!profile) return;
    setUploadError(null);
    const payload = serializeWindowedVersion(data);

    if (selectedFile && selectedExt && uploadedObjectKey !== data.object_key) {
      setUploading(true);
      setUploadProgress(0);
      try {
        const presigned = await aiModelsService.createCheckpointUploadUrl(modelId, {
          version: data.version,
          artifact_format: data.artifact_format,
          extension: selectedExt,
          sha256: data.sha256,
          size_bytes: data.size_bytes,
        });
        await aiModelsService.uploadCheckpointToR2(
          presigned.upload_url,
          selectedFile,
          presigned.required_headers,
          setUploadProgress
        );
        setUploadedObjectKey(presigned.object_key);
        payload.checkpoint.object_key = presigned.object_key;
        form.setValue("object_key", presigned.object_key, { shouldDirty: true });
      } catch (error) {
        const message = formatAIModelErrorMessage(
          error,
          "No se pudo subir el checkpoint a Cloudflare R2."
        );
        setUploadError(message);
        toast.error("Error al subir el checkpoint", { description: message });
        return;
      } finally {
        setUploading(false);
      }
    }

    try {
      const created = await mutation.mutateAsync(payload);
      await queryClient.invalidateQueries({
        queryKey: aiModelQueryKeys.versionDetail(modelId, created.id),
      });
      toast.success("Versión registrada correctamente");
      reset(defaults);
      onClose();
    } catch {
      /* Los valores se conservan para corregir o reintentar. */
    }
  };

  const handleInvalid = (invalidFields: FieldErrors<WindowedVersionFormValues>) => {
    notifyValidationIssues(collectErrorMessages(invalidFields));
    const targetStep = steps.findIndex(({ fields }) => fields.some((field) => invalidFields[field]));
    if (targetStep < 0) return;
    const firstField = steps[targetStep].fields.find((field) => invalidFields[field]);
    if (firstField) focusError(firstField, targetStep);
  };

  const handleCheckpointFile = async (file: File | undefined) => {
    if (!file || busy) return;
    const match = file.name.toLowerCase().match(/\.(pt|pth)$/);
    if (!match) {
      toast.error("Formato de archivo no válido", {
        description: "Selecciona un checkpoint PyTorch con extensión .pt o .pth.",
      });
      return;
    }
    if (file.size <= 0 || file.size > MAX_CHECKPOINT_BYTES) {
      toast.error("Tamaño de archivo fuera de rango", {
        description: "El checkpoint debe pesar entre 1 byte y 2 GiB (2147483648 bytes).",
      });
      return;
    }
    setHashing(true);
    setUploadError(null);
    setUploadedObjectKey(null);
    try {
      const ext = match[1] as "pt" | "pth";
      const sha256 = await computeFileSha256(file);
      const version = form.getValues("version")?.trim() || "{versión}";
      const objectKey = `models/${modelCode}/${version}/checkpoint-${sha256.slice(0, 12)}.${ext}`;
      form.setValue("size_bytes", file.size, { shouldDirty: true, shouldValidate: true });
      form.setValue("sha256", sha256, { shouldDirty: true, shouldValidate: true });
      form.setValue("object_key", objectKey, { shouldDirty: true, shouldValidate: true });
      setSelectedFile(file);
      setSelectedExt(ext);
      toast.success("Archivo listo para subir a R2", {
        description: `Se subirán ${(file.size / (1024 * 1024)).toFixed(2)} MB al confirmar el registro.`,
      });
    } catch (error) {
      toast.error("No se pudo leer el archivo", {
        description: error instanceof Error ? error.message : "Error al calcular el SHA-256.",
      });
    } finally {
      setHashing(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !profile) return;
    if (!lastStep) {
      advance();
      return;
    }
    void form.handleSubmit(submitVersion, handleInvalid)(event);
  };

  const channelOrder = channelCount ? Array.from({ length: values.slice_count }, (_, index) => index - Math.floor(values.slice_count / 2))
    .flatMap((offset) => (values.hu_windows ?? []).map((window) => `z${offset === 0 ? "" : offset > 0 ? `+${offset}` : offset}/${window.id}`)) : [];
  const summary = [
    ["Versión", `${values.version} · ${values.display_label}`],
    ["Arquitectura", `UNet2D · ${channelCount} → 1 · base ${values.base_channels}`],
    ["Dimensiones mínimas", `${values.min_height} × ${values.min_width} px`],
    ["Dimensiones recomendadas", `${values.recommended_height} × ${values.recommended_width} px`],
    ["Forma exacta", values.require_exact_shape ? `${values.recommended_height} × ${values.recommended_width} px` : "Flexible con cobertura completa"],
    ["Contexto de canales", `${values.slice_count} cortes × ${values.hu_windows?.length ?? 0} ventanas · bordes replicados`],
    ["Pipeline / esquema", "unet2d_ct_windowed_v2 · v2"],
    ["Motor", "unet2d_ct_windowed_v1"],
    ["Ventanas HU", (values.hu_windows ?? []).map((window) => `${window.id}: C ${window.center}, A ${window.width}`).join(" · ")],
    ["Orden de canales", channelOrder.join(" · ")],
    ["Parche / stride", `${values.patch_height} × ${values.patch_width} / ${values.stride_height} × ${values.stride_width}`],
    ["Umbral", values.default_threshold],
    ["Normalización y reconstrucción", "Recorte HU y escala 0–1 · media ponderada Hann, piso 0.05"],
    ["Posprocesamiento", "Sigmoide, combinación y umbral ≥"],
    ["Compatibilidad", `CT · PyTorch · ${[values.supports_cpu && "CPU", values.supports_gpu && "GPU"].filter(Boolean).join(" / ")}`],
    ["PyTorch mínimo", values.min_pytorch_version || "Sin especificar"],
    ["Worker mínimo", values.min_worker_version || "Sin especificar"],
  ];

  const digestPrefix = values.sha256?.trim().toLowerCase().slice(0, 12) || "{sha256}";

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-black/75 p-3 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <Card
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-version-title"
        aria-describedby="create-version-description"
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          if (busy) {
            event.preventDefault();
          } else if (event.shiftKey && event.target === headingRef.current) {
            event.preventDefault();
            submitRef.current?.focus();
          }
        }}
        className="flex w-full max-w-6xl max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden bg-[#0c0c0f] shadow-2xl sm:max-h-[calc(100dvh-2rem)]"
      >
        <form noValidate className="flex min-h-0 flex-col" onSubmit={handleSubmit}>
          <header className="shrink-0 border-b border-[#27272a] px-5 py-4 sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="create-version-title" className="text-lg font-semibold">Registrar versión</h2>
              <span className="text-xs font-mono text-[#c4b5fd]">Paso {step + 1} de {steps.length}</span>
            </div>
            <p id="create-version-description" className="mt-1 text-xs text-[#a1a1aa]">
              Metadatos de un checkpoint privado existente en la familia <span className="font-mono text-[#c4b5fd]">{modelCode}</span>.
            </p>
            <ol aria-label="Progreso del registro" className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
              {steps.map(({ title }, index) => (
                <li key={title} aria-current={step === index ? "step" : undefined}
                  className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-xs ${step === index ? "border-[#a78bfa] bg-[#a78bfa]/10 text-[#ddd6fe]" : index < step ? "border-[#27272a] bg-[#18181b] text-[#c4b5fd]" : "border-[#27272a] text-[#a1a1aa]"}`}>
                  <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-semibold ${step === index ? "bg-[#a78bfa] text-[#09090b]" : "bg-[#27272a]"}`}>
                    {index + 1}
                  </span>
                  <span className="min-w-0 break-words">{title}</span>
                </li>
              ))}
            </ol>
          </header>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7 sm:py-6" aria-label="Contenido del paso">
            <h3 ref={headingRef} tabIndex={-1} className="mb-4 text-base font-semibold focus:outline-none">
              {steps[step].title}
            </h3>
            {(mutation.isError || uploadError) && (
              <div role="alert" className="mb-4 flex gap-2 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">
                <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
                {uploadError || formatAIModelErrorMessage(mutation.error, "No se pudo registrar la versión. Verifica el checkpoint y los datos enviados.")}
              </div>
            )}
            {!profile && (
              <div role={capabilities.isPending ? "status" : "alert"} className="mb-4 rounded-lg border border-[#27272a] p-3 text-sm text-[#a1a1aa]">
                {capabilities.isPending ? "Consultando perfiles compatibles del backend..." : "El backend aún no publica el perfil de registro v2. El registro de versiones está bloqueado hasta actualizar el contrato."}
                {!capabilities.isPending && <Button type="button" variant="outline" size="sm" className="ml-2" onClick={() => void capabilities.refetch()}>Reintentar consulta</Button>}
              </div>
            )}

            <fieldset disabled={busy || !profile} className="min-w-0 space-y-5">
              {step === 0 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {input("version", "Versión (MAJOR.MINOR.PATCH)")}
                    {input("display_label", "Etiqueta")}
                    {input("architecture_key", "Arquitectura", "text", true)}
                    {fixedInput("version-class", "Clase", "UNet2D")}
                    {fixedInput("version-in-channels", "Canales de entrada", channelCount ? String(channelCount) : "Por configurar")}
                    {fixedInput("version-out-channels", "Canales de salida", "1")}
                    {input("base_channels", "Canales base", "number")}
                  </div>
                  <p className="text-xs text-[#a1a1aa]">
                    El backend admite UNet2D. Los canales de entrada se calculan a partir de los cortes y ventanas del paso siguiente; la salida es un canal.
                  </p>
                </>
              )}

              {step === 1 && (
                <div className="grid items-start gap-5 lg:grid-cols-2">
                  <div className="min-w-0 space-y-5">
                    <section className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/40 p-4 sm:p-5">
                      <div className="space-y-1">
                        <h4 className="text-sm font-semibold">Dimensiones de entrada</h4>
                        <p className="text-xs text-[#a1a1aa]">Entrada 2D · Múltiplos de 16 píxeles</p>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {input("min_height", "Altura mínima", "number")}
                        {input("min_width", "Anchura mínima", "number")}
                        {input("recommended_height", "Altura recomendada", "number")}
                        {input("recommended_width", "Anchura recomendada", "number")}
                      </div>
                      <label className="flex items-center gap-2.5 pt-1 text-xs">
                        <input type="checkbox" className="accent-[#a78bfa]" {...form.register("require_exact_shape")} />
                        Exigir dimensiones recomendadas exactas
                      </label>
                    </section>

                    <section className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/40 p-4 sm:p-5">
                      <h4 className="text-sm font-semibold">Parches de inferencia</h4>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {input("patch_height", "Parche alto", "number")}
                        {input("patch_width", "Parche ancho", "number")}
                        {input("stride_height", "Stride alto", "number")}
                        {input("stride_width", "Stride ancho", "number")}
                      </div>
                      <p className="text-xs text-[#a1a1aa]">Hann exterior · peso mínimo 0.05 · cobertura completa.</p>
                    </section>
                  </div>

                  <div className="min-w-0 space-y-5">
                    <section className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/40 p-4 sm:p-5">
                      <h4 className="text-sm font-semibold">Contexto y ventanas HU</h4>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {input("slice_count", "Cortes consecutivos", "number")}
                        {fixedInput("version-computed-channels", "Canales calculados", String(channelCount))}
                      </div>
                      <p className="text-xs text-[#a1a1aa]">Contexto centrado en cero, bordes replicados. Cada corte aporta {windows.fields.length} ventanas.</p>
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <h4 className="text-sm font-semibold">Ventanas HU</h4>
                        <Button name="hu_windows" type="button" variant="outline" size="sm" disabled={windows.fields.length >= (profile?.max_windows ?? 16)} onClick={() => windows.append({ id: "", center: NaN, width: NaN })}>Agregar ventana</Button>
                      </div>
                      <div className="space-y-3">
                        {windows.fields.map((window, index) => (
                          <div key={window.fieldKey} className="grid grid-cols-1 items-end gap-3 rounded-lg border border-[#27272a] bg-[#09090b]/40 p-3 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
                            {input(`hu_windows.${index}.id`, `ID ventana ${index + 1}`)}
                            {input(`hu_windows.${index}.center`, `Centro HU ${index + 1}`, "number")}
                            {input(`hu_windows.${index}.width`, `Ancho HU ${index + 1}`, "number")}
                            <Button type="button" variant="ghost" size="sm" aria-label={`Eliminar ventana ${index + 1}`} disabled={windows.fields.length <= 1} onClick={() => windows.remove(index)}>Quitar</Button>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-[#a1a1aa]">Cada ventana se recorta y escala de 0 a 1.</p>
                    </section>

                    <section className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/40 p-4 sm:p-5">
                      <h4 className="text-sm font-semibold">Pipeline y compatibilidad</h4>
                      {input("preprocessing_pipeline", "Pipeline de preprocesamiento", "text", true)}
                      {input("default_threshold", "Umbral predeterminado", "number")}
                      <p className="text-xs text-[#a1a1aa]">Sigmoide, combinación ponderada y umbral final. CT · PyTorch.</p>
                      <fieldset className="flex flex-wrap gap-5 pt-1">
                        <legend className="mb-1.5 text-xs text-[#a1a1aa]">Dispositivos compatibles</legend>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" className="accent-[#a78bfa]" {...form.register("supports_cpu")} aria-invalid={Boolean(errors.supports_cpu)} /> CPU
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" className="accent-[#a78bfa]" {...form.register("supports_gpu")} /> GPU
                        </label>
                      </fieldset>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {input("min_pytorch_version", "PyTorch mínimo (opcional)")}
                        {input("min_worker_version", "Worker mínimo (opcional)")}
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                  <section className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/40 p-4 sm:p-5">
                    <h4 className="text-sm font-semibold">Checkpoint privado R2</h4>
                    <div
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        void handleCheckpointFile(event.dataTransfer.files?.[0]);
                      }}
                      className="rounded-lg border border-dashed border-[#3f3f46] bg-[#09090b]/50 p-3.5 text-center transition-colors hover:border-[#a78bfa]/70"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pt,.pth"
                        className="sr-only"
                        aria-label="Seleccionar archivo de checkpoint (.pt o .pth)"
                        onChange={(event) => {
                          void handleCheckpointFile(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                      <div className="flex flex-col items-center gap-2">
                        {hashing || uploading ? (
                          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-[#a78bfa]" />
                        ) : (
                          <Upload aria-hidden="true" className="h-5 w-5 text-[#a78bfa]" />
                        )}
                        <p className="text-xs text-[#d4d4d8]">
                          {hashing
                            ? "Calculando tamaño y SHA-256..."
                            : uploading
                              ? `Subiendo checkpoint a Cloudflare R2... ${uploadProgress ?? 0}%`
                              : selectedFile
                                ? `Archivo listo: ${selectedFile.name}`
                                : "Arrastra tu archivo .pt / .pth o selecciónalo para calcular sus datos y subirlo a R2."}
                        </p>
                        {uploading && (
                          <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#27272a]">
                            <div
                              className="h-full bg-[#a78bfa] transition-all duration-150"
                              style={{ width: `${uploadProgress ?? 0}%` }}
                            />
                          </div>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {selectedFile ? "Cambiar archivo .pt / .pth" : "Seleccionar archivo .pt / .pth"}
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {input("artifact_format", "Formato del checkpoint", "text", true)}
                      {input("size_bytes", "Tamaño exacto en bytes", "number")}
                    </div>
                    {input("sha256", "SHA-256")}
                    <div className="space-y-1.5">
                      <Label htmlFor="version-object-key">Clave privada R2</Label>
                      <Input id="version-object-key" autoCapitalize="none" spellCheck={false}
                        className="aria-[invalid=true]:border-red-500/70"
                        {...form.register("object_key")}
                        aria-invalid={Boolean(errors.object_key)}
                        aria-describedby="version-object-key-help" />
                      <p id="version-object-key-help" className="break-all text-xs text-[#a1a1aa]">
                        models/{modelCode}/{values.version?.trim() || "{versión}"}/checkpoint-{digestPrefix}.pt o .pth
                      </p>
                    </div>
                    <p className="text-xs text-[#a1a1aa]">
                      {selectedFile
                        ? "Al pulsar «Registrar versión», el archivo se subirá automáticamente a Cloudflare R2 y se registrará la versión."
                        : "Si el checkpoint ya existe en R2, revisa que sus metadatos sean exactos antes de confirmar el registro."}
                    </p>
                  </section>
                  <section aria-label="Resumen de la versión" className="min-w-0 space-y-4 rounded-xl border border-[#27272a] bg-[#121215]/50 p-4 sm:p-5">
                    <h4 className="text-sm font-semibold">Resumen de la versión</h4>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 xl:grid-cols-3">
                      {summary.map(([label, value]) => (
                        <div key={label} className="min-w-0 border-b border-[#27272a]/70 pb-2 last:border-0">
                          <dt className="text-[11px] text-[#a1a1aa]">{label}</dt>
                          <dd className="mt-0.5 break-words text-xs text-[#fafafa]">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                </div>
              )}
            </fieldset>
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#27272a] bg-[#0c0c0f] px-5 py-4 sm:px-7">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <div className="ml-auto flex flex-wrap justify-end gap-2">
              {step > 0 && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => {
                  form.clearErrors();
                  setStep((current) => current - 1);
                }}>
                  Anterior
                </Button>
              )}
              <Button ref={submitRef} type="submit" disabled={busy || !profile}>
                {busy && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
                {lastStep ? "Registrar versión" : "Siguiente"}
              </Button>
            </div>
          </footer>
        </form>
      </Card>
    </div>,
    document.body
  );
}

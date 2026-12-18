import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateAIModelMutation } from "../hooks/useAIModels";
import { canManageAIModels, formatAIModelErrorMessage } from "../utils/aiModels.utils";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useDialogAccessibility } from "@/lib/hooks/useDialogAccessibility";
import { createAIModelSchema, type CreateAIModelFormValues } from "../schemas/aiModel.schemas";

export function AIModelCreateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const canManage = canManageAIModels(user);
  const mutation = useCreateAIModelMutation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const form = useForm<CreateAIModelFormValues>({
    resolver: zodResolver(createAIModelSchema),
    defaultValues: { code: "", name: "", task_type: "lung_nodule_segmentation", description: "" },
  });
  useEffect(() => {
    if (!open) form.reset();
  }, [form, open]);
  useDialogAccessibility({
    open: open && canManage,
    onClose,
    containerRef: dialogRef,
    preventClose: mutation.isPending,
  });

  if (!open || !canManage) return null;
  const fields = form.formState.errors;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !mutation.isPending) onClose();
      }}
    >
      <Card
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-model-title"
        tabIndex={-1}
        className="mx-auto my-4 w-full max-w-xl bg-[#0c0c0f]"
      >
        <CardContent className="p-5 sm:p-7">
          <form
            noValidate
            className="space-y-5"
            onSubmit={form.handleSubmit(async (values) => {
              try {
                await mutation.mutateAsync({ ...values, description: values.description || null });
                form.reset();
                onClose();
              } catch {
                /* Se conserva el formulario para corregir o reintentar. */
              }
            })}
          >
            <header>
              <h2 id="create-model-title" className="text-lg font-semibold">
                Registrar modelo
              </h2>
              <p className="mt-1 text-sm text-[#a1a1aa]">Crea una familia en el Model Registry.</p>
            </header>
            {mutation.isError && (
              <div
                role="alert"
                className="flex gap-2 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200"
              >
                <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
                {formatAIModelErrorMessage(
                  mutation.error,
                  "No se pudo registrar el modelo. Verifica que el código sea único."
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="new-model-name">Nombre</Label>
              <Input
                id="new-model-name"
                {...form.register("name")}
                aria-invalid={Boolean(fields.name)}
                aria-describedby={fields.name ? "new-model-name-error" : undefined}
              />
              {fields.name && (
                <p id="new-model-name-error" role="alert" className="text-xs text-red-300">
                  {fields.name.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-model-code">Código</Label>
              <Input
                id="new-model-code"
                autoCapitalize="none"
                spellCheck={false}
                {...form.register("code")}
                aria-invalid={Boolean(fields.code)}
                aria-describedby={fields.code ? "new-model-code-error" : "new-model-code-help"}
              />
              <p id="new-model-code-help" className="text-xs text-[#a1a1aa]">
                3 a 64 caracteres en minúsculas, números o guiones.
              </p>
              {fields.code && (
                <p id="new-model-code-error" role="alert" className="text-xs text-red-300">
                  {fields.code.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-model-task">Tipo de tarea</Label>
              <Input
                id="new-model-task"
                type="text"
                value="Segmentación de nódulos pulmonares"
                readOnly
                aria-describedby="new-model-task-help"
              />
              <input type="hidden" {...form.register("task_type")} />
              <p id="new-model-task-help" className="text-xs text-[#a1a1aa]">
                Único tipo de tarea admitido actualmente por el Model Registry.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-model-description">
                Descripción <span className="text-[#a1a1aa]">(opcional)</span>
              </Label>
              <textarea
                id="new-model-description"
                rows={3}
                className="w-full rounded-lg border border-[#27272a] bg-[#121215] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                {...form.register("description")}
                aria-invalid={Boolean(fields.description)}
              />
              {fields.description && (
                <p role="alert" className="text-xs text-red-300">
                  {fields.description.message}
                </p>
              )}
            </div>
            <div aria-live="polite">
              {mutation.isSuccess && (
                <p role="status" className="text-sm text-emerald-300">
                  Modelo registrado correctamente.
                </p>
              )}
            </div>
            <footer className="flex flex-col-reverse gap-2 border-t border-[#27272a] pt-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={mutation.isPending}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && (
                  <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                )}
                Registrar modelo
              </Button>
            </footer>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

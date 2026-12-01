import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2, Lock, Save, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getTodayLocalIsoDate,
  PATIENT_IDENTIFICATION_TYPE_OPTIONS,
  PATIENT_SEX_OPTIONS,
  patientFormSchema,
  type PatientFormValues,
} from "../schemas/patient.schemas";
import type { PatientCreateRequest, PatientSex, PatientUpdateRequest } from "../types";

export interface PatientFormProps {
  mode: "create" | "edit";
  initialValues?: Partial<PatientFormValues>;
  showSensitiveFields: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  successMessage?: string | null;
  submitLabel?: string;
  onCancel?: () => void;
  onSubmitPayload: (payload: PatientCreateRequest | PatientUpdateRequest) => Promise<void> | void;
}

const DEFAULT_FORM_VALUES: PatientFormValues = {
  first_name: "",
  last_name: "",
  birth_date: "",
  sex: "",
  identification_type: "",
  identification_number: "",
};

export function PatientForm({
  mode,
  initialValues,
  showSensitiveFields,
  isSubmitting = false,
  errorMessage,
  successMessage,
  submitLabel,
  onCancel,
  onSubmitPayload,
}: PatientFormProps) {
  const resolvedDefaults: PatientFormValues = {
    first_name: initialValues?.first_name ?? DEFAULT_FORM_VALUES.first_name,
    last_name: initialValues?.last_name ?? DEFAULT_FORM_VALUES.last_name,
    birth_date: initialValues?.birth_date ?? DEFAULT_FORM_VALUES.birth_date,
    sex: initialValues?.sex ?? DEFAULT_FORM_VALUES.sex,
    identification_type:
      showSensitiveFields && initialValues?.identification_type
        ? initialValues.identification_type
        : "",
    identification_number:
      showSensitiveFields && initialValues?.identification_number
        ? initialValues.identification_number
        : "",
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting: isFormSubmitting },
  } = useForm<PatientFormValues>({
    resolver: zodResolver(patientFormSchema),
    defaultValues: resolvedDefaults,
  });

  useEffect(() => {
    reset({
      first_name: initialValues?.first_name ?? "",
      last_name: initialValues?.last_name ?? "",
      birth_date: initialValues?.birth_date ?? "",
      sex: initialValues?.sex ?? "",
      identification_type:
        showSensitiveFields && initialValues?.identification_type
          ? initialValues.identification_type
          : "",
      identification_number:
        showSensitiveFields && initialValues?.identification_number
          ? initialValues.identification_number
          : "",
    });
  }, [
    initialValues?.first_name,
    initialValues?.last_name,
    initialValues?.birth_date,
    initialValues?.sex,
    initialValues?.identification_type,
    initialValues?.identification_number,
    showSensitiveFields,
    reset,
  ]);

  const submitting = isSubmitting || isFormSubmitting;
  const maxBirthDate = getTodayLocalIsoDate();

  const handleValidSubmit = async (values: PatientFormValues) => {
    if (submitting) return;

    const basePayload: PatientCreateRequest & PatientUpdateRequest = {
      first_name: values.first_name.trim(),
      last_name: values.last_name.trim(),
      birth_date: values.birth_date ? values.birth_date : null,
      sex: values.sex ? (values.sex as PatientSex) : null,
    };

    if (showSensitiveFields) {
      basePayload.identification_type = values.identification_type
        ? values.identification_type.trim().toLowerCase()
        : null;
      basePayload.identification_number = values.identification_number
        ? values.identification_number.trim()
        : null;
    }

    await onSubmitPayload(basePayload);
  };

  return (
    <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-5">
      {errorMessage && (
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
        </Alert>
      )}

      {successMessage && (
        <Alert
          variant="success"
          className="bg-[#065f46]/25 border-[#34d399]/40 text-[#34d399]"
        >
          <CheckCircle2 className="h-4 w-4 text-[#34d399]" />
          <AlertDescription className="text-xs">{successMessage}</AlertDescription>
        </Alert>
      )}

      {/* Demographic & Clinical Identity Section */}
      <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <CardTitle className="text-base font-semibold text-[#fafafa]">
            Datos Demográficos del Paciente
          </CardTitle>
          <CardDescription className="text-xs text-[#a1a1aa]">
            Campos permitidos por el contrato administrativo de LungSeg. Los campos de nombre y
            apellidos son obligatorios.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="first_name" className="text-[#fafafa]">
              Nombre <span className="text-[#ef4444]">*</span>
            </Label>
            <Input
              id="first_name"
              type="text"
              maxLength={100}
              disabled={submitting}
              placeholder="Ej. Elena"
              className="h-9 bg-[#121215] border-[#27272a] text-xs text-[#fafafa] placeholder:text-[#52525b] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
              {...register("first_name")}
            />
            {errors.first_name && (
              <p role="alert" className="text-[11px] text-[#fca5a5]">
                {errors.first_name.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="last_name" className="text-[#fafafa]">
              Apellidos <span className="text-[#ef4444]">*</span>
            </Label>
            <Input
              id="last_name"
              type="text"
              maxLength={100}
              disabled={submitting}
              placeholder="Ej. Navarro Ruiz"
              className="h-9 bg-[#121215] border-[#27272a] text-xs text-[#fafafa] placeholder:text-[#52525b] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
              {...register("last_name")}
            />
            {errors.last_name && (
              <p role="alert" className="text-[11px] text-[#fca5a5]">
                {errors.last_name.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="birth_date" className="text-[#fafafa]">
              Fecha de nacimiento
            </Label>
            <Input
              id="birth_date"
              type="date"
              max={maxBirthDate}
              disabled={submitting}
              className="h-9 bg-[#121215] border-[#27272a] text-xs text-[#fafafa] font-mono focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
              {...register("birth_date")}
            />
            {errors.birth_date && (
              <p role="alert" className="text-[11px] text-[#fca5a5]">
                {errors.birth_date.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sex" className="text-[#fafafa]">
              Sexo
            </Label>
            <select
              id="sex"
              disabled={submitting}
              className="h-9 w-full rounded-md border border-[#27272a] bg-[#121215] px-3 py-1.5 text-xs text-[#fafafa] focus-visible:outline-none focus-visible:border-[#a78bfa] focus-visible:ring-2 focus-visible:ring-[#a78bfa]/40 disabled:cursor-not-allowed disabled:opacity-50"
              {...register("sex")}
            >
              <option value="">No especificado</option>
              {PATIENT_SEX_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {errors.sex && (
              <p role="alert" className="text-[11px] text-[#fca5a5]">
                {errors.sex.message}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Sensitive Identification Section */}
      {showSensitiveFields ? (
        <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
          <CardHeader className="pb-4 border-b border-[#18181b]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#34d399]" />
                <CardTitle className="text-base font-semibold text-[#fafafa]">
                  Documento de Identificación (Opcional)
                </CardTitle>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#18181b] border border-[#27272a] text-[#a78bfa]">
                PAR COMPLETO REQUERIDO
              </span>
            </div>
            <CardDescription className="text-xs text-[#a1a1aa]">
              Si proporcionas un documento, debes completar tanto el tipo como el número de
              identificación.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="identification_type" className="text-[#fafafa]">
                Tipo de identificación
              </Label>
              <Input
                id="identification_type"
                type="text"
                maxLength={30}
                list="patient-identification-types"
                disabled={submitting}
                placeholder="Ej. dni, nie, passport"
                className="h-9 bg-[#121215] border-[#27272a] text-xs text-[#fafafa] font-mono placeholder:text-[#52525b] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
                {...register("identification_type")}
              />
              <datalist id="patient-identification-types">
                {PATIENT_IDENTIFICATION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </datalist>
              {errors.identification_type && (
                <p role="alert" className="text-[11px] text-[#fca5a5]">
                  {errors.identification_type.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="identification_number" className="text-[#fafafa]">
                Número de identificación
              </Label>
              <Input
                id="identification_number"
                type="text"
                maxLength={100}
                disabled={submitting}
                placeholder="Documento del paciente"
                autoComplete="off"
                className="h-9 bg-[#121215] border-[#27272a] text-xs text-[#fafafa] font-mono placeholder:text-[#52525b] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
                {...register("identification_number")}
              />
              {errors.identification_number && (
                <p role="alert" className="text-[11px] text-[#fca5a5]">
                  {errors.identification_number.message}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="p-4 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex items-start gap-3 text-xs text-[#a1a1aa]">
          <Lock className="w-4 h-4 text-[#a78bfa] shrink-0 mt-0.5" />
          <div className="flex flex-col gap-1">
            <span className="font-medium text-[#fafafa]">
              Sección de identificación protegida
            </span>
            <span>
              No se ha verificado el permiso <code className="font-mono">patients:read_sensitive</code>{" "}
              para visualizar o editar el documento de identificación. Los valores existentes en el
              servidor no serán modificados ni sobrescritos al guardar.
            </span>
          </div>
        </div>
      )}

      {/* Form Actions */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onCancel}
            className="h-9 px-4 rounded-lg bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa]"
          >
            Cancelar
          </Button>
        )}
        <Button
          type="submit"
          disabled={submitting || (mode === "edit" && !isDirty)}
          className="h-9 px-4 rounded-lg bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] text-xs font-semibold gap-1.5"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{mode === "create" ? "Registrando..." : "Guardando..."}</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>
                {submitLabel ?? (mode === "create" ? "Registrar paciente" : "Guardar cambios")}
              </span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

import { z } from "zod";

export const createAIModelSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/,
      "Usa minúsculas, números o guiones (3–64 caracteres)."
    ),
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(120, "Máximo 120 caracteres."),
  task_type: z.literal("lung_nodule_segmentation"),
  description: z.string().trim().max(4000, "Máximo 4000 caracteres."),
});
export type CreateAIModelFormValues = z.infer<typeof createAIModelSchema>;

export const requiredNumber = z.coerce.number({ invalid_type_error: "Ingresa un número válido." });
export const positiveInteger = requiredNumber.int("Ingresa un número entero.").positive("Debe ser mayor que cero.");
export const dimension = positiveInteger.max(2147483647).multipleOf(16, "Debe ser múltiplo de 16.");

const versionIdentityFields = z.object({
  version: z
    .string()
    .trim()
    .max(32)
    .regex(/^[0-9]+\.[0-9]+\.[0-9]+(-[a-z0-9.-]+)?$/, "Usa el formato MAJOR.MINOR.PATCH."),
  display_label: z.string().trim().min(1, "La etiqueta es obligatoria.").max(120),
  architecture_key: z.literal("unet2d"),
  base_channels: positiveInteger.max(2147483647),
});

const huValue = z.preprocess(
  (value) => value === null || (typeof value === "string" && value.trim() === "") ? undefined : value,
  requiredNumber.finite()
);

export const versionInferenceFields = z.object({
  min_height: dimension,
  min_width: dimension,
  recommended_height: dimension,
  recommended_width: dimension,
  channel_context: z.literal("6_adjacent_or_multiwindow_slices").nullable().default(null),
  preprocessing_pipeline: z.literal("exp05_ct_6ch_v1"),
  hu_min: huValue,
  hu_max: huValue,
  default_threshold: requiredNumber.gt(0, "Debe ser mayor que cero.").lt(1, "Debe ser menor que uno.")
    .multipleOf(0.0001, "Usa como máximo cuatro decimales."),
  min_pytorch_version: z
    .string()
    .regex(/^\d+\.\d+(\.\d+)?$/)
    .or(z.literal("")),
  min_worker_version: z
    .string()
    .max(32)
    .regex(/^[0-9]+\.[0-9]+\.[0-9]+(-[a-z0-9.-]+)?$/)
    .or(z.literal("")),
  supports_cpu: z.boolean(),
  supports_gpu: z.boolean(),
});

export const versionCheckpointFields = z.object({
  artifact_format: z.enum(["state_dict_pt", "safetensors"]),
  object_key: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^models\/[a-z0-9._/-]+$/, "La clave debe pertenecer al prefijo privado models/.")
    .refine((key) => !key.includes(".."), "La clave no puede contener segmentos '..'."),
  sha256: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[0-9a-f]{64}$/, "Ingresa 64 caracteres hexadecimales SHA-256."),
  size_bytes: positiveInteger.max(2147483648),
});

export function validateDimensionsAndDevices(values: Pick<z.infer<typeof versionInferenceFields>, "min_height" | "min_width" | "recommended_height" | "recommended_width" | "supports_cpu" | "supports_gpu">, ctx: z.RefinementCtx) {
  if (values.min_height > values.recommended_height) {
    ctx.addIssue({
      code: "custom",
      path: ["recommended_height"],
      message: "Debe ser igual o mayor que la altura mínima.",
    });
  }
  if (values.min_width > values.recommended_width) {
    ctx.addIssue({
      code: "custom",
      path: ["recommended_width"],
      message: "Debe ser igual o mayor que la anchura mínima.",
    });
  }
  if (!values.supports_cpu && !values.supports_gpu) {
    ctx.addIssue({
      code: "custom",
      path: ["supports_cpu"],
      message: "Selecciona al menos un dispositivo compatible.",
    });
  }
}

function validateInference(values: z.infer<typeof versionInferenceFields>, ctx: z.RefinementCtx) {
  validateDimensionsAndDevices(values, ctx);
  if (values.hu_min >= values.hu_max) {
    ctx.addIssue({ code: "custom", path: ["hu_max"], message: "El máximo debe superar el mínimo." });
  }
}

const versionFields = versionIdentityFields.merge(versionInferenceFields).merge(versionCheckpointFields);

export const aiModelVersionIdentitySchema = versionIdentityFields;
export const aiModelVersionInferenceSchema = versionInferenceFields.superRefine(validateInference);

export function createAIModelVersionSchemaForFamily(modelCode?: string) {
  return versionFields.superRefine((values, ctx) => {
    validateInference(values, ctx);
    validateVersionCheckpoint(values, ctx, modelCode);
  });
}

export function validateVersionCheckpoint(values: z.infer<typeof versionCheckpointFields> & { version: string }, ctx: z.RefinementCtx, modelCode?: string) {
    const keyModelCode = values.object_key.split("/")[1];
    if (modelCode && keyModelCode !== modelCode) {
      ctx.addIssue({ code: "custom", path: ["object_key"], message: "La clave debe corresponder al código de esta familia." });
      return;
    }
    const keyPrefix = `models/${keyModelCode}/${values.version}/checkpoint-${values.sha256.slice(0, 12)}.`;
    const extensions = values.artifact_format === "state_dict_pt" ? ["pt", "pth"] : ["safetensors"];
    if (!extensions.some((extension) => values.object_key === keyPrefix + extension)) {
      ctx.addIssue({
        code: "custom",
        path: ["object_key"],
        message:
          "La clave debe seguir el formato models/{código}/{versión}/checkpoint-{12 primeros caracteres del SHA-256}.{extensión}.",
      });
    }
}

export const createAIModelVersionSchema = createAIModelVersionSchemaForFamily();
export type CreateAIModelVersionFormValues = z.infer<typeof createAIModelVersionSchema>;

export const changeAIModelVersionStatusSchema = z.object({
  status: z.enum(["verified", "available", "retired"]),
  reason: z.string().trim().max(1000, "Máximo 1000 caracteres."),
});
export type ChangeAIModelVersionStatusFormValues = z.infer<typeof changeAIModelVersionStatusSchema>;

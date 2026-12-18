import { z } from "zod";
import {
  aiModelVersionIdentitySchema, dimension, positiveInteger, requiredNumber,
  validateDimensionsAndDevices, validateVersionCheckpoint, versionCheckpointFields, versionInferenceFields,
} from "./aiModel.schemas";
import type { AIModelVersionCreateRequest } from "../types";

const huNumber = z.preprocess((value) => value === null || (typeof value === "string" && !value.trim()) ? undefined : value, requiredNumber.finite());
const huWindow = z.object({
  id: z.string().trim().regex(/^[a-z][a-z0-9_-]{0,31}$/, "Usa un identificador de ventana válido."),
  center: huNumber,
  width: z.preprocess((value) => value === null || (typeof value === "string" && !value.trim()) ? undefined : value, requiredNumber.finite().positive("El ancho debe ser positivo.")),
});

const inferenceFields = versionInferenceFields.pick({
  min_height: true, min_width: true, recommended_height: true, recommended_width: true,
  default_threshold: true, min_pytorch_version: true, min_worker_version: true, supports_cpu: true, supports_gpu: true,
}).extend({
  preprocessing_pipeline: z.literal("unet2d_ct_windowed_v2"),
  slice_count: positiveInteger.max(31).refine((count) => count % 2 === 1, "La cantidad de cortes debe ser impar."),
  hu_windows: z.array(huWindow).min(1, "Agrega al menos una ventana.").max(16),
  patch_height: dimension,
  patch_width: dimension,
  stride_height: positiveInteger.max(2147483647),
  stride_width: positiveInteger.max(2147483647),
  require_exact_shape: z.boolean(),
});

function validateWindowedInference(values: z.infer<typeof inferenceFields>, ctx: z.RefinementCtx) {
  validateDimensionsAndDevices(values, ctx);
  const ids = new Set<string>();
  values.hu_windows.forEach((window, index) => {
    if (ids.has(window.id)) ctx.addIssue({ code: "custom", path: ["hu_windows", index, "id"], message: "Identificador duplicado." });
    ids.add(window.id);
    const low = window.center - window.width / 2;
    const high = window.center + window.width / 2;
    if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) ctx.addIssue({ code: "custom", path: ["hu_windows", index, "width"], message: "Ventana HU no representable." });
  });
  for (const axis of ["height", "width"] as const) {
    const patch = values[`patch_${axis}`];
    const stride = values[`stride_${axis}`];
    if (stride > patch) ctx.addIssue({ code: "custom", path: [`stride_${axis}`], message: "El stride no puede superar el parche." });
    for (const field of [`min_${axis}`, `recommended_${axis}`] as const) {
      if (values[field] < patch || (values[field] - patch) % stride !== 0) {
        ctx.addIssue({ code: "custom", path: [field], message: "La cuadrícula de parches debe cubrir toda la dimensión." });
      }
    }
  }
}

export const windowedInferenceSchema = inferenceFields.superRefine(validateWindowedInference);
const windowedFields = aiModelVersionIdentitySchema.merge(inferenceFields).merge(versionCheckpointFields.extend({ artifact_format: z.literal("state_dict_pt") }));
export function createWindowedVersionSchema(modelCode?: string) {
  return windowedFields.superRefine((values, ctx) => {
    validateWindowedInference(values, ctx);
    validateVersionCheckpoint(values, ctx, modelCode);
  });
}

export type WindowedVersionFormValues = z.infer<typeof windowedFields>;

export function serializeWindowedVersion(data: WindowedVersionFormValues): AIModelVersionCreateRequest {
  const radius = Math.floor(data.slice_count / 2);
  const offsets = Array.from({ length: data.slice_count }, (_, index) => index - radius);
  const channelOrder = offsets.flatMap((slice_offset) => data.hu_windows.map((window) => ({ slice_offset, window_id: window.id })));
  const inChannels = channelOrder.length;
  return {
    version: data.version, display_label: data.display_label, architecture_key: data.architecture_key,
    architecture_config: { class: "UNet2D", in_channels: inChannels, out_channels: 1, base_channels: data.base_channels },
    in_channels: inChannels, out_channels: 1, base_channels: data.base_channels,
    input_dimensions: {
      ndim: 2, min_height: data.min_height, min_width: data.min_width,
      recommended_height: data.recommended_height, recommended_width: data.recommended_width, divisibility_factor: 16,
      ...(data.require_exact_shape ? { required_shape: [data.recommended_height, data.recommended_width] } : {}),
    },
    preprocessing_pipeline: data.preprocessing_pipeline,
    pipeline_config: {
      schema_version: 2, engine_key: "unet2d_ct_windowed_v1", input_space: "native_hu_zyx",
      slice_context: { offsets, boundary: "replicate_edge" }, hu_windows: data.hu_windows, channel_order: channelOrder,
      patch_size: [data.patch_height, data.patch_width], stride: [data.stride_height, data.stride_width],
      normalization: "clip_window_min_max_0_1",
      reconstruction: { method: "weighted_probability_mean", weight_map: "hann_outer", minimum_weight: 0.05, coverage: "reject_uncovered" },
      postprocessing: "sigmoid_weighted_mean_gte_threshold", checkpoint_loader: "pytorch_model_state_dict_weights_only",
    },
    default_threshold: data.default_threshold,
    compatibility: { modalities: ["CT"], framework: "pytorch", supports_cpu: data.supports_cpu, supports_gpu: data.supports_gpu,
      artifact_format: data.artifact_format, ...(data.min_pytorch_version ? { min_pytorch_version: data.min_pytorch_version } : {}),
      ...(data.min_worker_version ? { min_worker_version: data.min_worker_version } : {}),
    },
    checkpoint: { artifact_format: data.artifact_format, object_key: data.object_key, sha256: data.sha256, size_bytes: data.size_bytes, content_type: "application/octet-stream" },
  };
}

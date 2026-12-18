export type AITaskType = "lung_nodule_segmentation";
export type AIModelStatus = "active" | "retired";
export type AIModelVersionStatus = "registered" | "verified" | "available" | "retired";
export type AICheckpointFormat = "state_dict_pt" | "safetensors";
export type AIModelCreateRequest = Pick<AIModel, "code" | "name" | "task_type" | "description">;

export interface AIHUWindow { id: string; center: number; width: number }
export interface AIChannelReference { slice_offset: number; window_id: string }
export interface AIWindowedPipelineConfig {
  schema_version: 2;
  engine_key: "unet2d_ct_windowed_v1";
  input_space: "native_hu_zyx";
  slice_context: { offsets: number[]; boundary: "replicate_edge" };
  hu_windows: AIHUWindow[];
  channel_order: AIChannelReference[];
  patch_size: [number, number];
  stride: [number, number];
  normalization: "clip_window_min_max_0_1";
  reconstruction: { method: "weighted_probability_mean"; weight_map: "hann_outer"; minimum_weight: 0.05; coverage: "reject_uncovered" };
  postprocessing: "sigmoid_weighted_mean_gte_threshold";
  checkpoint_loader: "pytorch_model_state_dict_weights_only";
}

export interface AIRegistrationProfile {
  architecture_key: "unet2d";
  preprocessing_pipeline: "unet2d_ct_windowed_v2";
  schema_version: 2;
  engine_key: "unet2d_ct_windowed_v1";
  artifact_formats: ["state_dict_pt"];
  max_slices: 31;
  max_windows: 16;
}
export interface AIRegistryCapabilities { registration_profiles: AIRegistrationProfile[] }

export interface AIModelVersionCreateRequest {
  version: string;
  display_label: string;
  architecture_key: string;
  architecture_config: {
    class: "UNet2D";
    in_channels: number;
    out_channels: number;
    base_channels: number;
  };
  in_channels: number;
  out_channels: number;
  base_channels: number;
  input_dimensions: {
    ndim: 2;
    min_height: number;
    min_width: number;
    recommended_height: number;
    recommended_width: number;
    divisibility_factor: 16;
    channel_context?: "6_adjacent_or_multiwindow_slices" | null;
    required_shape?: [number, number] | null;
  };
  preprocessing_pipeline: string;
  pipeline_config: {
    hu_window: [number, number];
    normalization: "min_max_0_1";
    postprocessing: "sigmoid_binary_threshold";
  } | AIWindowedPipelineConfig;
  default_threshold: number;
  compatibility: {
    modalities: ["CT"];
    supports_cpu: boolean;
    supports_gpu: boolean;
    framework: "pytorch";
    artifact_format: AICheckpointFormat;
    min_pytorch_version?: string | null;
    min_worker_version?: string | null;
  };
  checkpoint: {
    artifact_format: AICheckpointFormat;
    object_key: string;
    sha256: string;
    size_bytes: number;
    content_type?: "application/octet-stream";
  };
}

export interface AICheckpointUploadUrlRequest {
  version: string;
  artifact_format: AICheckpointFormat;
  extension: "pt" | "pth" | "safetensors";
  sha256: string;
  size_bytes: number;
}

export interface AICheckpointUploadUrlResponse {
  upload_url: string;
  object_key: string;
  expires_in: number;
  required_headers: Record<string, string>;
}

export interface AIModelVersionStatusChangeRequest {
  status: "verified" | "available" | "retired";
  reason?: string | null;
}

export interface AIDefaultModelChangeRequest {
  task_type: AITaskType;
  model_version_id: string;
  expected_revision: number;
  reason?: string | null;
}

export interface AIModel {
  id: string;
  code: string;
  name: string;
  task_type: AITaskType;
  description: string | null;
  status: AIModelStatus;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

/** ArtifactView exposed by the administrative registry endpoints. */
export interface AIModelArtifact {
  id: string;
  artifact_role: string;
  artifact_format: string;
  object_key: string;
  storage_bucket: string;
  sha256: string;
  size_bytes: number;
  content_type: string;
  is_primary: boolean;
  verified_at: string | null;
}

export interface AIClinicalCompatibility {
  modalities: ["CT"];
  supports_cpu: boolean;
  supports_gpu: boolean;
}

export interface AIModelCompatibility extends AIClinicalCompatibility {
  framework: "pytorch";
  artifact_format: AICheckpointFormat;
  min_pytorch_version?: string | null;
  min_worker_version?: string | null;
}

export interface AIVerificationSummary {
  algorithm?: "sha256" | null;
  head_size_bytes?: number | null;
  storage_verified?: boolean;
  runtime_verified?: boolean;
  reason_code?: string | null;
  configuration_sha256?: string | null;
  runtime_configuration_sha256?: string | null;
}

export interface AIModelVersion {
  id: string;
  model_id: string;
  version: string;
  display_label: string;
  status: AIModelVersionStatus;
  architecture_key: string;
  architecture_config: Record<string, unknown>;
  in_channels: number;
  out_channels: number;
  base_channels: number;
  input_dimensions: Record<string, unknown>;
  preprocessing_pipeline: string;
  pipeline_config: Record<string, unknown>;
  default_threshold: number;
  compatibility: AIModelCompatibility;
  verification_status: string;
  verification_summary: AIVerificationSummary | null;
  verified_at: string | null;
  verified_by: string | null;
  activated_at: string | null;
  retired_at: string | null;
  retirement_reason: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  artifacts: AIModelArtifact[];
}

/** Clinical projection returned by GET /ai-models/default. */
export interface AIDefaultModelConfig {
  task_type: AITaskType;
  model_id: string;
  model_code: string;
  model_name: string;
  model_version_id: string;
  version: string;
  display_label: string;
  architecture_key: string;
  in_channels: number;
  out_channels: number;
  base_channels: number;
  preprocessing_pipeline: string;
  default_threshold: number;
  compatibility: AIClinicalCompatibility;
  revision: number;
  updated_at: string;
}

export interface AIRegistryResponse<T> {
  data: T;
  message?: string;
}

export interface AIRegistryPage<T> {
  data: T[];
  total: number;
  page: number;
  size: number;
}

export interface AIRegistryPagination {
  page?: number;
  size?: number;
}

export interface ListAIModelsParams extends AIRegistryPagination {
  code?: string;
  task_type?: AITaskType;
  status?: AIModelStatus;
}

export interface ListAIModelVersionsParams extends AIRegistryPagination {
  version?: string;
  status?: AIModelVersionStatus;
}

export type PaginatedAIModelsResponse = AIRegistryPage<AIModel>;
export type PaginatedAIModelVersionsResponse = AIRegistryPage<AIModelVersion>;

import { apiClient } from "@/lib/api/client";
import type { StudyPage, StudyResponse } from "../types";
import type { CleanupView, ImportCreate, ImportFileBatchView, ImportFileCreate, ImportFileState, ImportFileView, ImportState, ImportView, UploadAuthorization } from "../types/dicomImports";

function importsPath(studyId: string, importId?: string) {
  const path = `/studies/${encodeURIComponent(studyId)}/imports`;
  return importId ? `${path}/${encodeURIComponent(importId)}` : path;
}

export const dicomImportsService = {
  async create(studyId: string, payload: ImportCreate, key: string, signal?: AbortSignal) {
    const response = await apiClient.post<StudyResponse<ImportView>>(importsPath(studyId), payload, { signal, headers: { "Idempotency-Key": key } });
    return response.data.data;
  },
  async list(studyId: string, page = 1, size = 20, signal?: AbortSignal, state?: ImportState) {
    const response = await apiClient.get<StudyPage<ImportView>>(importsPath(studyId), { params: { page, size, state }, signal });
    return response.data;
  },
  async get(studyId: string, importId: string, signal?: AbortSignal) {
    const response = await apiClient.get<StudyResponse<ImportView>>(importsPath(studyId, importId), { signal });
    return response.data.data;
  },
  async cancel(studyId: string, importId: string, revision: number, signal?: AbortSignal) {
    await apiClient.delete(importsPath(studyId, importId), { params: { revision }, signal });
  },
  async register(studyId: string, importId: string, files: ImportFileCreate[], key: string, signal?: AbortSignal) {
    const response = await apiClient.post<StudyResponse<ImportFileBatchView>>(`${importsPath(studyId, importId)}/files`, { files }, { signal, headers: { "Idempotency-Key": key } });
    return response.data.data;
  },
  async listFiles(studyId: string, importId: string, page = 1, size = 100, signal?: AbortSignal, state?: ImportFileState) {
    const response = await apiClient.get<StudyPage<ImportFileView>>(`${importsPath(studyId, importId)}/files`, { params: { page, size, state }, signal });
    return response.data;
  },
  async authorize(studyId: string, importId: string, fileId: string, signal?: AbortSignal) {
    const response = await apiClient.post<StudyResponse<UploadAuthorization>>(`${importsPath(studyId, importId)}/files/${encodeURIComponent(fileId)}/authorize`, undefined, { signal });
    return response.data.data;
  },
  async confirm(studyId: string, importId: string, fileId: string, attempt: number, signal?: AbortSignal) {
    const response = await apiClient.post<StudyResponse<ImportFileView>>(`${importsPath(studyId, importId)}/files/${encodeURIComponent(fileId)}/confirm`, { upload_attempt: attempt }, { signal, timeout: 180000 });
    return response.data.data;
  },
  async cleanup(studyId: string, importId: string, signal?: AbortSignal) {
    const response = await apiClient.post<StudyResponse<CleanupView>>(`${importsPath(studyId, importId)}/cleanup`, undefined, { signal });
    return response.data.data;
  },
};

export class R2UploadError extends Error {
  constructor(readonly status?: number) {
    super(status ? `La transferencia a R2 devolvió HTTP ${status}.` : "No se pudo completar la transferencia a R2. Comprueba la conexión y CORS.");
  }
}

// Use raw XHR for upload progress, outside the authenticated API client.
export function uploadDicomToR2(authorization: UploadAuthorization, file: File, signal: AbortSignal, onProgress: (bytes: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Transferencia detenida", "AbortError"));
    let url: URL;
    try {
      url = new URL(authorization.upload_url ?? "");
      if (url.protocol !== "https:" || !url.hostname.endsWith(".r2.cloudflarestorage.com") || url.username || url.password || !authorization.expires_in || authorization.expires_in <= 0 || file.size !== authorization.file.declared_size) throw new Error();
    } catch {
      return reject(new Error("La autorización de transferencia no es válida."));
    }
    const headers = new Map(Object.entries(authorization.headers).map(([name, value]) => [name.toLowerCase(), value]));
    if (headers.get("content-type") !== "application/octet-stream" || headers.get("if-none-match") !== "*" || headers.get("cache-control") !== "private, no-store" || [...headers.keys()].some((name) => !["content-type", "if-none-match", "cache-control", "content-length"].includes(name)) || (headers.has("content-length") && headers.get("content-length") !== String(file.size))) {
      return reject(new Error("Las cabeceras de transferencia no coinciden con el contrato."));
    }
    const xhr = new XMLHttpRequest();
    let settled = false;
    const abort = () => {
      xhr.abort();
      finish(new DOMException("Transferencia detenida", "AbortError"));
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      if (signal.aborted) reject(new DOMException("Transferencia detenida", "AbortError"));
      else if (error) reject(error);
      else resolve();
    };
    try {
      xhr.open("PUT", authorization.upload_url!);
      xhr.withCredentials = false;
      for (const [name, value] of headers) {
        if (name !== "content-length") xhr.setRequestHeader(name, value);
      }
      xhr.upload.onprogress = (event) => onProgress(Math.min(file.size, event.loaded));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(file.size);
          finish();
        } else finish(new R2UploadError(xhr.status));
      };
      xhr.onerror = () => finish(new R2UploadError());
      xhr.ontimeout = () => finish(new R2UploadError());
      xhr.onabort = () => finish(new DOMException("Transferencia detenida", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      xhr.send(file);
    } catch {
      finish(new R2UploadError());
    }
  });
}

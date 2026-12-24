import { extractApiError } from "@/lib/api/errors";
import type { ImportFileCreate, ImportFileView, ImportLimits, ImportView } from "../types/dicomImports";
import { dicomImportsService as api, R2UploadError, uploadDicomToR2 } from "./dicomImports.service";

export const IMPORT_LIMITS = { max_file_count: 10000, max_total_bytes: 50 * 1024 ** 3, max_file_bytes: 512 * 1024 ** 2, max_upload_attempts: 3, ttl_seconds: 86400 };
export const UPLOAD_CONCURRENCY = 3;
export const canTransfer = (session: ImportView) => ["created", "uploading"].includes(session.state) && Date.parse(session.expires_at) > Date.now();

export interface LocalDicomFile {
  file: File;
  sha256: string;
}

export function validateSelection(files: File[], limits: ImportLimits = IMPORT_LIMITS) {
  if (!files.length || files.length > limits.max_file_count) throw new Error(`Selecciona entre 1 y ${limits.max_file_count} archivos.`);
  if (files.some((file) => file.size < 1 || file.size > limits.max_file_bytes)) throw new Error(`Cada archivo debe tener entre 1 y ${limits.max_file_bytes} bytes.`);
  if (files.reduce((sum, file) => sum + file.size, 0) > limits.max_total_bytes) throw new Error("La selección supera el tamaño máximo de la sesión.");
}

async function digest(bytes: BufferSource) {
  if (!crypto.subtle) throw new Error("Se requiere HTTPS o localhost para calcular la integridad de los archivos.");
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashFiles(files: File[], signal: AbortSignal, onProgress: (done: number) => void): Promise<LocalDicomFile[]> {
  const result: LocalDicomFile[] = [];
  // Read one file at a time to bound memory usage.
  for (const file of files) {
    signal.throwIfAborted();
    const bytes = await file.arrayBuffer();
    const sha256 = await digest(bytes);
    signal.throwIfAborted();
    result.push({ file, sha256 });
    onProgress(result.length);
  }
  return result;
}

const signature = (size: number, sha: string) => `${size}:${sha}`;
const localSignature = (entry: LocalDicomFile) => signature(entry.file.size, entry.sha256);

function inventoryFilename(file: File) {
  const name = file.name.trim();
  return name && name !== "." && name !== ".." && Array.from(name).length <= 255
    && !/[/\\:\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) ? name : undefined;
}

export function matchUnambiguousOriginals(inventory: ImportFileView[], local: LocalDicomFile[]) {
  const originals = new Map<string, File | null>();
  for (const entry of local) {
    const key = localSignature(entry);
    originals.set(key, originals.has(key) ? null : entry.file);
  }
  const occurrences = new Map<string, number>();
  for (const slot of inventory) {
    const key = signature(slot.declared_size, slot.declared_sha256);
    occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  }
  const matches = new Map<string, File>();
  for (const slot of inventory) {
    const key = signature(slot.declared_size, slot.declared_sha256);
    const file = originals.get(key);
    if (file && occurrences.get(key) === 1) matches.set(slot.id, file);
  }
  return matches;
}

async function stableUuid(value: string) {
  const hash = await digest(new TextEncoder().encode(value));
  // RFC 9562 custom UUID (version 8), derived from the immutable command contents.
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function createImport(studyId: string, userId: string, files: LocalDicomFile[], signal: AbortSignal) {
  const payload = { expected_file_count: files.length, expected_total_bytes: files.reduce((sum, entry) => sum + entry.file.size, 0) };
  const storageKey = `dicom-import-intent:${userId}:${studyId}`;
  const raw = sessionStorage.getItem(storageKey);
  const pending = raw ? JSON.parse(raw) as { key: string; fingerprint: string } : null;
  const key = pending?.key ?? crypto.randomUUID();
  const fingerprint = await digest(new TextEncoder().encode(`${key}:${files.map(localSignature).sort().join("|")}`));
  if (pending && pending.fingerprint !== fingerprint) throw new Error("Existe una creación pendiente. Selecciona el inventario original para recuperar la misma sesión.");
  signal.throwIfAborted();
  sessionStorage.setItem(storageKey, JSON.stringify({ key, fingerprint }));
  try {
    const session = await api.create(studyId, payload, key, signal);
    if (session.study_id !== studyId || session.created_by !== userId || !session.id) throw new Error("La sesión devuelta no corresponde al estudio.");
    sessionStorage.removeItem(storageKey);
    return session;
  } catch (error) {
    const { status } = extractApiError(error);
    if (!pending && [400, 401, 403, 404, 413, 422].includes(status ?? 0)) sessionStorage.removeItem(storageKey);
    throw error;
  }
}

export async function readInventory(studyId: string, importId: string, signal: AbortSignal) {
  const files: ImportFileView[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await api.listFiles(studyId, importId, page, 100, signal);
    files.push(...result.data);
    if (files.length >= result.total || result.data.length === 0) break;
  }
  if (new Set(files.map((file) => file.id)).size !== files.length) throw new Error("El inventario cambió durante la consulta. Actualízalo antes de continuar.");
  return files;
}

export async function reconcileInventory(session: ImportView, inventory: ImportFileView[], local: LocalDicomFile[], signal: AbortSignal) {
  const available = new Map<string, ImportFileView[]>();
  for (const slot of inventory) {
    const key = signature(slot.declared_size, slot.declared_sha256);
    const group = available.get(key) ?? [];
    group.push(slot);
    available.set(key, group);
  }
  // Prefer matching slots that still need bytes; duplicates keep distinct slot identities.
  for (const group of available.values()) group.sort((a, b) => Number(a.transport_verified) - Number(b.transport_verified) || a.id.localeCompare(b.id));
  const matched = new Map<string, LocalDicomFile>();
  const missing: LocalDicomFile[] = [];
  for (const entry of local) {
    const slot = available.get(localSignature(entry))?.shift();
    if (slot) matched.set(slot.id, entry);
    else missing.push(entry);
  }
  if (missing.length === 0) return { slots: inventory, matched };
  const total = local.reduce((sum, entry) => sum + entry.file.size, 0);
  if (local.length !== session.expected_file_count || total !== session.expected_total_bytes || matched.size !== inventory.length) {
    throw new Error("Algunos archivos no coinciden con el inventario. Para completar registros pendientes, vuelve a seleccionar la colección original completa.");
  }
  const used = new Set(inventory.map((slot) => slot.client_file_id));
  const declarations: { entry: LocalDicomFile; payload: ImportFileCreate }[] = [];
  const occurrences = new Map<string, number>();
  for (const entry of missing.sort((a, b) => localSignature(a).localeCompare(localSignature(b)))) {
    signal.throwIfAborted();
    const key = localSignature(entry);
    let index = occurrences.get(key) ?? 0;
    let id = await stableUuid(`${session.id}:${key}:${index}`);
    while (used.has(id)) id = await stableUuid(`${session.id}:${key}:${++index}`);
    occurrences.set(key, index + 1);
    used.add(id);
    const name = session.supports_original_filename ? inventoryFilename(entry.file) : undefined;
    declarations.push({
      entry,
      payload: { client_file_id: id, size_bytes: entry.file.size, sha256: entry.sha256, ...(name ? { original_filename: name } : {}) },
    });
  }
  const slots = [...inventory];
  for (let index = 0; index < declarations.length; index += 100) {
    signal.throwIfAborted();
    const batch = declarations.slice(index, index + 100);
    const key = await stableUuid(`${session.id}:register:${batch.map((item) => item.payload.client_file_id).join("|")}`);
    const response = await api.register(session.study_id, session.id, batch.map((item) => item.payload), key, signal);
    const entries = new Map(batch.map((item) => [item.payload.client_file_id, item.entry]));
    if (response.files.length !== batch.length || new Set(response.files.map((slot) => slot.client_file_id)).size !== batch.length) throw new Error("El registro de inventario devolvió una respuesta incompleta.");
    for (const slot of response.files) {
      const entry = entries.get(slot.client_file_id);
      if (!entry || slot.declared_size !== entry.file.size || slot.declared_sha256 !== entry.sha256) throw new Error("La declaración devuelta no coincide con el archivo seleccionado.");
      slots.push(slot);
      matched.set(slot.id, entry);
    }
  }
  return { slots, matched };
}

export function importError(error: unknown) {
  if (error instanceof R2UploadError) return error.message;
  const { status, code } = extractApiError(error);
  if (status === 401) return "La sesión de usuario expiró. Inicia sesión nuevamente.";
  if (status === 403 || status === 404) return "La importación ya no está disponible para tu cuenta.";
  if (status === 410 || code === "IMPORT_EXPIRED") return "La sesión de importación ha caducado.";
  if (code === "UPLOAD_NOT_RECEIVED") return "R2 aún no ha recibido el archivo. Puedes renovar la autorización y reintentar.";
  if (code === "UPLOAD_INTEGRITY_MISMATCH") return "El tamaño o SHA-256 recibido difiere. Reintenta con los bytes originales.";
  if (code === "IDEMPOTENCY_IN_PROGRESS") return "Hay una operación en curso. Actualiza y vuelve a intentar cuando termine.";
  if (status === 409) return "Conflicto de estado, revisión o intención. Actualiza antes de reintentar.";
  if (status === 413) return "El inventario supera los límites de la importación.";
  if (status === 422 || status === 400) return "El servidor rechazó los datos de la importación.";
  if (status === 429) return "Se alcanzó el límite de intentos u operaciones.";
  if (status && status >= 500) return "El servicio de importación o almacenamiento no está disponible. Reintenta después de consultar el estado.";
  if (code === "ERR_NETWORK") return "No se pudo conectar con el servidor. Consulta el estado antes de reintentar.";
  // Local validation errors are controlled; never surface Axios request details or signed URLs.
  return !status && error instanceof Error && !('isAxiosError' in error) ? error.message : "No se pudo completar la operación. Consulta el estado antes de reintentar.";
}

interface TransferEvents {
  slot: (file: ImportFileView) => void;
  progress: (fileId: string, bytes: number) => void;
  error: (fileId: string, message: string) => void;
}

function checkedSlot(expected: ImportFileView, actual: ImportFileView) {
  if (expected.id !== actual.id || expected.client_file_id !== actual.client_file_id || expected.declared_sha256 !== actual.declared_sha256 || expected.declared_size !== actual.declared_size) throw new Error("La respuesta de transferencia no corresponde al archivo registrado.");
  return actual;
}

export async function transferInventory(session: ImportView, slots: ImportFileView[], local: Map<string, LocalDicomFile>, signal: AbortSignal, events: TransferEvents) {
  const candidates: ImportFileView[] = [];
  const verified = new Set(slots.filter((slot) => slot.transport_verified).map((slot) => slot.id));
  const confirm = async (slot: ImportFileView) => {
    signal.throwIfAborted();
    const confirmed = checkedSlot(slot, await api.confirm(session.study_id, session.id, slot.id, slot.upload_attempt, signal));
    if (!confirmed.transport_verified) throw new Error("El servidor todavía no confirma la integridad del archivo.");
    verified.add(slot.id);
    events.slot(confirmed);
  };
  // Confirm any uncertain previous PUT before issuing another URL, even without local files.
  for (const slot of slots) {
    signal.throwIfAborted();
    if (slot.transport_verified || !["pending", "uploading", "failed"].includes(slot.state)) continue;
    if (slot.state === "uploading") {
      try { await confirm(slot); continue; }
      catch (error) {
        signal.throwIfAborted();
        const { code } = extractApiError(error);
        if (code !== "UPLOAD_NOT_RECEIVED") {
          if (code !== "UPLOAD_INTEGRITY_MISMATCH") throw error;
          events.error(slot.id, importError(error));
          continue;
        }
      }
    }
    if (!local.has(slot.id)) {
      events.error(slot.id, "Selecciona nuevamente el archivo original para continuar.");
      continue;
    }
    if (slot.state !== "uploading" && slot.upload_attempt >= session.limits.max_upload_attempts) {
      events.error(slot.id, "Se alcanzó el máximo de intentos de carga.");
      continue;
    }
    candidates.push(slot);
  }
  for (let index = 0; index < candidates.length; index += UPLOAD_CONCURRENCY) {
    const wave = candidates.slice(index, index + UPLOAD_CONCURRENCY);
    const pending = new Map<string, Promise<{ slot: ImportFileView; putError: unknown }>>();
    let blocked = 0;
    try {
      // Start each PUT as soon as it's authorized. Authorization and confirmation share a backend lease.
      for (const slot of wave) {
        signal.throwIfAborted();
        const authorization = await api.authorize(session.study_id, session.id, slot.id, signal);
        const current = checkedSlot(slot, authorization.file);
        events.slot(current);
        if (current.transport_verified) {
          verified.add(current.id);
          continue;
        }
        if (!authorization.upload_url || current.state !== "uploading" || current.upload_attempt < 1) throw new Error("No se recibió una autorización de carga válida.");
        const entry = local.get(slot.id)!;
        pending.set(current.id, uploadDicomToR2(authorization, entry.file, signal, (bytes) => events.progress(current.id, bytes))
          .then(() => ({ slot: current, putError: null }), (putError: unknown) => ({ slot: current, putError })));
      }
      // Once all authorizations are done, confirm finished PUTs while the others continue.
      while (pending.size) {
        const { slot, putError } = await Promise.race(pending.values());
        pending.delete(slot.id);
        signal.throwIfAborted();
        try { await confirm(slot); }
        catch (error) {
          signal.throwIfAborted();
          const { code } = extractApiError(error);
          if (code !== "UPLOAD_NOT_RECEIVED" && code !== "UPLOAD_INTEGRITY_MISMATCH") throw error;
          if (code === "UPLOAD_NOT_RECEIVED" && putError instanceof R2UploadError
            && (putError.status === undefined || putError.status === 401 || putError.status === 403)) blocked++;
          events.error(slot.id, putError ? `${importError(putError)} ${importError(error)}` : importError(error));
        } finally {
          events.progress(slot.id, 0);
        }
      }
    } finally {
      // Keep the wave owned by this run even when a later authorization or verification fails.
      await Promise.all(pending.values());
    }
    if (blocked === wave.length && index + wave.length < candidates.length) {
      throw new Error("Carga en pausa. R2 no recibió ningún archivo del último grupo. Revisa la conexión y la configuración CORS de R2 antes de reanudar esta sesión.");
    }
  }
  return {
    verified: verified.size,
    verifiedBytes: slots.reduce((total, slot) => total + (verified.has(slot.id) ? slot.declared_size : 0), 0),
    expected: session.expected_file_count,
  };
}

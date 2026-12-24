import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useBeforeUnload, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { useAuth } from "@/features/auth/context/AuthContext";
import { canReadStudies, canUpdateStudy, isStudyId, StudyScopeError, useAssignedStudyQuery } from "@/features/studies/hooks/useStudies";
import { StudyAccessDenied, StudyLoading, StudyReadError } from "@/features/studies/components/StudyReadUI";
import { dicomImportsService as api } from "@/features/studies/services/dicomImports.service";
import { canTransfer, createImport, hashFiles, IMPORT_LIMITS, importError, matchUnambiguousOriginals, readInventory, reconcileInventory, transferInventory, validateSelection } from "@/features/studies/services/dicomTransfer";
import type { StudyView } from "@/features/studies/types";
import type { ImportFileState, ImportFileView, ImportState, ImportView } from "@/features/studies/types/dicomImports";
import { formatDateTime } from "@/lib/formatters";
import { extractApiError } from "@/lib/api/errors";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";

const DicomLocalReview = lazy(() => import("../components/DicomLocalReview"));

const sessionLabels: Record<ImportState, string> = {
  created: "Creada", uploading: "En transferencia", validating: "En validación", needs_review: "Requiere revisión", ready: "Preparada", publishing: "Publicando", published: "Publicada", failed: "Fallida", cancelled: "Cancelada", expired: "Caducada",
};
const fileLabels: Record<ImportFileState, string> = {
  pending: "Pendiente", uploading: "Carga autorizada", uploaded: "Recibido", verified: "Validado", duplicate: "Duplicado", excluded: "Excluido", promoted: "Promovido", failed: "Fallido",
};
const dicomLabels = { pending: "Pendiente de clasificación", valid: "DICOM válido", invalid: "DICOM inválido", undetermined: "Clasificación indeterminada" };

function bytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KiB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  return `${(value / 1024 ** 3).toFixed(2)} GiB`;
}

function checkSession(session: ImportView, studyId: string, userId: string, id?: string) {
  if (!isStudyId(session.id) || session.study_id !== studyId || session.created_by !== userId || (id && session.id !== id)) throw new StudyScopeError();
  return session;
}

function isArchivedImport(session: ImportView) {
  return session.state === "cancelled" || session.state === "expired";
}

function hasCompleteTransfer(session: ImportView) {
  return ["created", "uploading"].includes(session.state)
    && session.expected_file_count > 0
    && session.progress.received_file_count === session.expected_file_count
    && session.progress.received_bytes === session.expected_total_bytes;
}

function sessionLabel(session: ImportView, transferring = false) {
  if (hasCompleteTransfer(session)) return "Transferencia completada";
  if (transferring) return "En transferencia";
  return session.state === "uploading" ? "Transferencia pendiente" : sessionLabels[session.state];
}

type SelectedFile = { file: File; path: string };
type DirectoryPicker = (options: { id: string; mode: "read" }) => Promise<FileSystemDirectoryHandle>;

async function readPickedFolder(folder: FileSystemDirectoryHandle, maxFiles: number) {
  const files: SelectedFile[] = [];

  async function walk(directory: FileSystemDirectoryHandle, path: string) {
    const iterableDirectory = directory as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
    for await (const entry of iterableDirectory.values()) {
      const entryPath = `${path}/${entry.name}`;
      if (entry.kind === "directory") {
        await walk(entry as FileSystemDirectoryHandle, entryPath);
      } else {
        if (files.length >= maxFiles) throw new Error(`La selección supera el máximo de ${maxFiles} archivos por sesión.`);
        const file = await (entry as FileSystemFileHandle).getFile();
        files.push({ file, path: entryPath });
      }
    }
  }

  await walk(folder, folder.name);
  if (!files.length) throw new Error("La carpeta seleccionada está vacía.");
  return files;
}

async function readDroppedFiles(transfer: DataTransfer, maxFiles: number) {
  // The drag data store is only readable during the drop event.
  const items = Array.from(transfer.items)
    .filter((item) => item.kind === "file")
    .map((item) => {
      const entry = item.webkitGetAsEntry?.();
      return entry ?? item.getAsFile();
    });
  const files: SelectedFile[] = items.length
    ? []
    : Array.from(transfer.files, (file) => ({ file, path: file.name }));

  async function walk(entry: FileSystemEntry) {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      add(file, entry.fullPath.replace(/^\//, ""));
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // Chromium returns directory entries in batches.
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  }

  function add(file: File, path: string) {
    if (files.length >= maxFiles) throw new Error(`La selección supera el máximo de ${maxFiles} archivos por sesión.`);
    files.push({ file, path });
  }

  for (const item of items) {
    if (item instanceof File) add(item, item.name);
    else if (item) await walk(item);
    else throw new Error("No se pudo leer uno de los elementos. Prueba con «Seleccionar archivos».");
  }
  if (!files.length) throw new Error("No se encontraron archivos en la selección.");
  return files;
}

function ImportWorkspace({ study, userId, canWrite }: { study: StudyView; userId: string; canWrite: boolean }) {
  const queryClient = useQueryClient();
  const { search } = useLocation();
  const [sessionPage, setSessionPage] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [filePage, setFilePage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectedFile[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [previewSelectionOpen, setPreviewSelectionOpen] = useState(false);
  const [activeTransferId, setActiveTransferId] = useState<string | null>(null);
  const [readingSelection, setReadingSelection] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const readingFiles = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dropArea = useRef<HTMLElement>(null);
  const [localNames, setLocalNames] = useState<Record<string, string>>({});
  const [originalMatch, setOriginalMatch] = useState<{ selection: SelectedFile[]; names?: Record<string, string>; files?: SelectedFile[] } | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [confirmation, setConfirmation] = useState<"cancel" | "cleanup" | null>(null);
  const [uploadConfirmation, setUploadConfirmation] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const allowed = useRef(canWrite);
  allowed.current = canWrite;
  const scope = ["studies", "RADIOLOGIST", userId, "dicom-imports", study.id] as const;
  const listKey = [...scope, "list"];
  const sessionKey = [...scope, "session", selectedId];
  const inventoryKey = [...scope, "inventory", selectedId];
  const options = { retry: false, gcTime: 0, refetchOnWindowFocus: false } as const;
  const sessions = useQuery({ ...options, queryKey: listKey, enabled: !busy && !denied, queryFn: async ({ signal }) => {
    const items = new Map<string, ImportView>();
    const pageSize = 100;
    for (let page = 1; ; page++) {
      const response = await api.list(study.id, page, pageSize, signal);
      for (const item of response.data) items.set(item.id, checkSession(item, study.id, userId));
      if (!response.data.length || page * pageSize >= response.total) break;
    }
    return [...items.values()];
  } });
  const detail = useQuery({ ...options, queryKey: sessionKey, enabled: !!selectedId && !busy && !denied, queryFn: async ({ signal }) => checkSession(await api.get(study.id, selectedId!, signal), study.id, userId, selectedId!) });
  const inventory = useQuery({ ...options, queryKey: inventoryKey, enabled: !!selectedId && detail.isSuccess && !busy && !denied, queryFn: ({ signal }) => readInventory(study.id, selectedId!, signal) });
  const session = detail.data;
  const slots = inventory.data ?? [];
  const limits = session?.limits ?? IMPORT_LIMITS;
  const listedSessions = sessions.data ?? [];
  const displayedSessions = session && activeTransferId === session.id
    ? [session, ...listedSessions.filter((item) => item.id !== session.id)]
    : listedSessions;
  const visibleSessions = (sessions.data || activeTransferId) ? displayedSessions.filter((item) => isArchivedImport(item) === showHistory) : undefined;
  const currentPage = Math.min(sessionPage, Math.max(1, Math.ceil((visibleSessions?.length ?? 0) / 20)));
  const visibleSession = session && isArchivedImport(session) === showHistory ? session : undefined;
  const transferComplete = !!visibleSession && hasCompleteTransfer(visibleSession);
  const reviewOriginals = transferComplete && canWrite && previewSelectionOpen;
  const previewFiles = reviewOriginals
    ? (originalMatch?.selection === selection ? originalMatch.files ?? [] : [])
    : selection;
  const editable = !showHistory && canWrite && (!selectedId || (!!visibleSession && canTransfer(visibleSession) && !transferComplete));
  const selectionDisabled = busy || readingSelection;
  const directoryPicker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  const selectedBytes = selection.reduce((sum, { file }) => sum + file.size, 0);
  const verifiedBytes = slots.reduce((sum, slot) => sum + (slot.transport_verified ? slot.declared_size : 0), 0);
  const sentBytes = slots.reduce((sum, slot) => sum + (slot.transport_verified ? 0 : progress[slot.id] ?? 0), 0);
  const verifiedCount = slots.filter((slot) => slot.transport_verified).length;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  useEffect(() => { if (!canWrite) controller.current?.abort(); }, [canWrite]);
  useEffect(() => {
    if (!reviewOriginals) return;
    dropArea.current?.focus({ preventScroll: true });
    dropArea.current?.scrollIntoView?.({ block: "center" });
  }, [reviewOriginals]);
  useEffect(() => {
    if (!reviewOriginals || !inventory.data || !selection.length) return;
    const signal = new AbortController();
    const paths = new Map(selection.map(({ file, path }) => [file, path]));
    const declared = inventory.data;
    void hashFiles([...paths.keys()], signal.signal, () => {}).then((originals) => {
      if (signal.signal.aborted) return;
      const matches = matchUnambiguousOriginals(declared, originals);
      const matchedFiles = new Set(matches.values());
      setOriginalMatch({
        selection,
        names: Object.fromEntries([...matches].map(([id, file]) => [id, paths.get(file) ?? file.name])),
        files: selection.filter(({ file }) => matchedFiles.has(file)),
      });
    }, () => {
      if (!signal.signal.aborted) setOriginalMatch({ selection });
    });
    return () => signal.abort();
  }, [reviewOriginals, inventory.data, selection]);
  useBeforeUnload((event) => {
    if (controller.current) { event.preventDefault(); event.returnValue = ""; }
  });

  function chooseSession(id: string | null) {
    setSelectedId(id);
    setFilePage(1);
    setSelection([]);
    setReviewOpen(false);
    setPreviewSelectionOpen(false);
    setLocalNames({});
    setOriginalMatch(null);
    setFileErrors({});
    setProgress({});
    setStatus(null);
    setError(null);
  }

  function toggleHistory() {
    if (showHistory && selectedId && (!session || isArchivedImport(session))) chooseSession(null);
    setShowHistory(!showHistory);
    setSessionPage(1);
  }

  function selectFiles(files: SelectedFile[]) {
    if (!files.length) return;
    const next = [...selection, ...files];
    try {
      validateSelection(next.map(({ file }) => file), limits);
      setReviewOpen(false);
      setSelection(next);
      setError(null);
    } catch (err) { setError(importError(err)); }
  }

  function dragFiles(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = selectionDisabled ? "none" : "copy";
    if (!selectionDisabled) setDraggingFiles(true);
  }

  async function readSelection(read: () => Promise<SelectedFile[]>) {
    if (busy || readingFiles.current) return;
    readingFiles.current = true;
    setReadingSelection(true);
    setError(null);
    try {
      const files = await read();
      if (mounted.current && allowed.current) selectFiles(files);
    } catch (err) {
      if (mounted.current) {
        setError(err instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(err.name)
          ? "El navegador no dio acceso a la carpeta. Puedes arrastrarla al recuadro."
          : importError(err));
      }
    } finally {
      readingFiles.current = false;
      if (mounted.current) setReadingSelection(false);
    }
  }

  function dropFiles(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDraggingFiles(false);
    const transfer = event.dataTransfer;
    if (transfer.types.includes("Files")) {
      void readSelection(() => readDroppedFiles(transfer, limits.max_file_count));
    }
  }

  function pickFolder() {
    if (!directoryPicker) return;
    void readSelection(async () => {
      let folder: FileSystemDirectoryHandle;
      try {
        folder = await directoryPicker.call(window, { id: "dicom-import", mode: "read" });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return [];
        throw err;
      }
      return readPickedFolder(folder, limits.max_file_count);
    });
  }

  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (controller.current || !allowed.current || denied) return;
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await queryClient.cancelQueries({ queryKey: scope });
      current.signal.throwIfAborted();
      await operation(current.signal);
    } catch (err) {
      if (!mounted.current) return;
      if (current.signal.aborted) setStatus("Operación detenida. Actualiza la sesión para recuperar el estado del servidor.");
      else {
        const failure = extractApiError(err);
        if (err instanceof StudyScopeError || [401, 403, 404].includes(failure.status ?? 0)) {
          setDenied(true);
          setSelection([]);
          setLocalNames({});
          setProgress({});
          setFileErrors({});
          queryClient.removeQueries({ queryKey: scope });
        }
        setError(err instanceof StudyScopeError ? "La importación no pertenece a tu cuenta o estudio." : importError(err));
      }
    } finally {
      controller.current = null;
      if (mounted.current) {
        setBusy(false);
        setActiveTransferId(null);
        setProgress({});
        void queryClient.invalidateQueries({ queryKey: scope });
      }
    }
  }

  function startTransfer() {
    void run(async (signal) => {
      setFileErrors({});
      setLocalNames({});
      const paths = new Map(selection.map(({ file, path }) => [file, path]));
      const files = selection.map(({ file }) => file);
      if (files.length) validateSelection(files, limits);
      else if (!selectedId) throw new Error("Selecciona los archivos de la importación.");
      setStatus("Calculando SHA-256 de los archivos…");
      const local = await hashFiles(files, signal, (done) => setStatus(`Preparando archivos: ${done}/${files.length}`));
      signal.throwIfAborted();
      const current = selectedId
        ? checkSession(await api.get(study.id, selectedId, signal), study.id, userId, selectedId)
        : checkSession(await createImport(study.id, userId, local, signal), study.id, userId);
      signal.throwIfAborted();
      setSelectedId(current.id);
      setActiveTransferId(current.id);
      queryClient.setQueryData([...scope, "session", current.id], current);
      if (!canTransfer(current)) throw new Error("La sesión está cerrada o no admite transferencias.");
      if (files.length) validateSelection(files, current.limits);
      setStatus("Consultando y registrando el inventario…");
      const existing = await readInventory(study.id, current.id, signal);
      const { slots: registered, matched } = await reconcileInventory(current, existing, local, signal);
      const key = [...scope, "inventory", current.id];
      queryClient.setQueryData(key, registered);
      setLocalNames(Object.fromEntries([...matched].map(([id, entry]) => [id, paths.get(entry.file) ?? entry.file.name])));
      setStatus("Transfiriendo y verificando archivos…");
      const result = await transferInventory(current, registered, matched, signal, {
        slot: (slot) => queryClient.setQueryData<ImportFileView[]>(key, (previous = []) => previous.map((item) => item.id === slot.id ? slot : item)),
        progress: (id, value) => setProgress((previous) => ({ ...previous, [id]: value })),
        error: (id, message) => setFileErrors((previous) => ({ ...previous, [id]: message })),
      });
      signal.throwIfAborted();
      const complete = result.verified === result.expected && result.verifiedBytes === current.expected_total_bytes;
      if (complete) {
        const confirmed = { ...current, progress: { ...current.progress, registered_file_count: registered.length, received_file_count: result.verified, received_bytes: result.verifiedBytes } };
        queryClient.setQueryData([...scope, "session", current.id], confirmed);
        queryClient.setQueryData<ImportView[]>(listKey, (previous) => [confirmed, ...(previous ?? []).filter((item) => item.id !== current.id)]);
        setStatus(null);
        if (!hasCompleteTransfer(current)) {
          toast.success("Transferencia DICOM completada", { description: `${result.verified} de ${result.expected} archivos recibidos y verificados.` });
        }
      } else {
        setStatus(`Carga incompleta. El servidor verificó ${result.verified} de ${result.expected} archivos. Puedes reanudar esta sesión.`);
      }
    });
  }

  function closeSession() {
    if (!session || !confirmation) return;
    const action = confirmation;
    setConfirmation(null);
    void run(async (signal) => {
      if (action === "cancel") {
        await api.cancel(study.id, session.id, session.revision, signal);
        chooseSession(null);
        setSessionPage(1);
        queryClient.setQueryData<ImportView[]>(listKey, (previous) => previous?.map((item) =>
          item.id === session.id ? { ...item, state: "cancelled" } : item));
        setStatus("Sesión cancelada. Disponible en el historial.");
      } else {
        const result = await api.cleanup(study.id, session.id, signal);
        const recheck = result.needs_recheck ? "Puedes volver a solicitar la limpieza para comprobar si llegaron objetos después del barrido." : "";
        if (result.deferred_until) {
          setStatus(`Limpieza aplazada hasta ${formatDateTime(result.deferred_until)}. Vuelve a pulsar «Solicitar limpieza» a partir de esa hora. El servidor espera a que caduquen las autorizaciones de carga.`);
        } else {
          const summary = result.deleted_count
            ? `R2 aceptó eliminar ${result.deleted_count} ${result.deleted_count === 1 ? "objeto temporal" : "objetos temporales"}.`
            : "El barrido encontró 0 objetos temporales para eliminar en R2.";
          setStatus([summary, recheck].filter(Boolean).join(" "));
        }
      }
    });
  }

  const accessError = [sessions.error, detail.error, inventory.error].some((err) => err instanceof StudyScopeError || [401, 403, 404].includes(extractApiError(err).status ?? 0));
  if (denied || accessError) return <div className="space-y-4"><Alert variant="destructive"><AlertDescription>{error ?? "La importación no está disponible para tu cuenta."}</AlertDescription></Alert><Button asChild variant="outline"><Link to={`${RADIOLOGY_ROUTES.studies}/${study.id}${search}`}>Volver al detalle</Link></Button></div>;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <Button asChild variant="outline" size="sm" className="self-start"><Link to={`${RADIOLOGY_ROUTES.studies}/${study.id}${search}`}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />Volver al detalle</Link></Button>
      <header><h1 className="text-xl font-bold sm:text-2xl">Archivos DICOM</h1><p className="mt-1 break-words text-sm text-[#a1a1aa]">{study.title}</p></header>
      <Alert><AlertDescription>La vista previa analiza archivos locales. El servidor verifica la integridad de la transferencia y la publicación clínica sigue pendiente.</AlertDescription></Alert>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {status && <p role="status" className="text-sm text-[#a1a1aa]">{status}</p>}
      <Card className="border-[#27272a] bg-[#0c0c0f]">
        <CardHeader className="flex flex-wrap items-start justify-between gap-2 sm:flex-row sm:items-center">
          <CardTitle className="text-base">{showHistory ? "Historial de importaciones" : "Sesiones de importación"}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void queryClient.invalidateQueries({ queryKey: scope })}>Actualizar sesiones</Button>
            <Button variant="outline" size="sm" disabled={selectionDisabled} onClick={toggleHistory}>{showHistory ? "Cerrar historial" : "Ver historial"}</Button>
            {canWrite && !showHistory && <Button size="sm" disabled={selectionDisabled} onClick={() => chooseSession(null)}>Nueva importación</Button>}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessions.isError ? <StudyReadError error={sessions.error} retry={() => void sessions.refetch()} label="Reintentar sesiones" /> : sessions.isPending && !busy ? <StudyLoading label="Consultando importaciones…" /> : null}
          {visibleSessions?.length === 0 && <p className="text-sm text-[#a1a1aa]">{showHistory ? "No hay sesiones canceladas ni vencidas." : "No hay importaciones para mostrar."}</p>}
          {visibleSessions?.slice((currentPage - 1) * 20, currentPage * 20).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#27272a] p-3"><div className="min-w-0"><p className="text-sm font-medium">{sessionLabel(item, activeTransferId === item.id)} · {activeTransferId === item.id ? Math.max(verifiedCount, item.progress.received_file_count) : item.progress.received_file_count}/{item.expected_file_count} recibidos</p><p className="break-all text-xs text-[#a1a1aa]">{item.id}</p><p className="text-xs text-[#a1a1aa]">{formatDateTime(item.created_at)}</p></div><Button variant={selectedId === item.id ? "secondary" : "outline"} size="sm" disabled={selectionDisabled} onClick={() => chooseSession(item.id)} aria-label={`Abrir sesión ${item.id}`}>Abrir sesión</Button></div>)}
          {visibleSessions && visibleSessions.length > 20 && <PaginationBar page={currentPage} size={20} total={visibleSessions.length} itemLabel="sesiones" onPageChange={setSessionPage} />}
        </CardContent>
      </Card>
      {selectedId && !session && !busy && (detail.isError ? <StudyReadError error={detail.error} retry={() => void detail.refetch()} label="Reintentar sesión" /> : <StudyLoading label="Consultando sesión…" />)}
      {visibleSession && (
        <Card className="border-[#27272a] bg-[#0c0c0f]">
          <CardHeader>
            <CardTitle className="text-base">Sesión seleccionada · {sessionLabel(visibleSession, activeTransferId === visibleSession.id)}</CardTitle>
            <p className="break-all text-xs text-[#a1a1aa]">{visibleSession.id}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {transferComplete && (
              <div role="status" className="rounded-lg border border-emerald-900 bg-emerald-950/30 p-3 text-sm">
                <p className="font-semibold text-emerald-300">Carga completada</p>
                <p className="text-[#d4d4d8]">El servidor verificó {visibleSession.expected_file_count} de {visibleSession.expected_file_count} archivos.</p>
                <p className="mt-1 text-xs text-[#a1a1aa]">Clasificación DICOM y publicación clínica pendientes.</p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <p className="text-sm">Archivos registrados: {busy ? Math.max(slots.length, visibleSession.progress.registered_file_count) : visibleSession.progress.registered_file_count}/{visibleSession.expected_file_count}</p>
              <p className="text-sm">Caduca: {formatDateTime(visibleSession.expires_at)}</p>
              <p className="text-sm">Recepción confirmada: {busy ? Math.max(verifiedCount, visibleSession.progress.received_file_count) : visibleSession.progress.received_file_count}/{visibleSession.expected_file_count}</p>
              <p className="text-sm">Bytes verificados: {bytes(busy ? Math.max(verifiedBytes, visibleSession.progress.received_bytes) : visibleSession.progress.received_bytes)} / {bytes(visibleSession.expected_total_bytes)}</p>
            </div>
            {!transferComplete && (
              <div>
                <label htmlFor="dicom-global-progress" className="block text-xs text-[#a1a1aa]">Progreso global de transferencia (incluye bytes en tránsito)</label>
                <progress
                  id="dicom-global-progress"
                  max={visibleSession.expected_total_bytes}
                  value={Math.min(visibleSession.expected_total_bytes, busy ? Math.max(verifiedBytes + sentBytes, visibleSession.progress.received_bytes) : visibleSession.progress.received_bytes)}
                  className="mt-2 h-3 w-full accent-[#a78bfa]"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {transferComplete && canWrite && (
                selection.length > 0
                  ? <Button disabled={selectionDisabled || reviewOpen || !previewFiles.length} onClick={() => setReviewOpen(true)}>Previsualizar TC y máscaras</Button>
                  : <Button variant="outline" disabled={selectionDisabled || previewSelectionOpen} onClick={() => setPreviewSelectionOpen(true)}>Vista previa desde carpeta</Button>
              )}
              {canWrite && canTransfer(visibleSession) && <Button variant={transferComplete ? "outline" : "destructive"} disabled={selectionDisabled} onClick={() => setConfirmation("cancel")}>Cancelar sesión</Button>}
              {canWrite && isArchivedImport(visibleSession) && <Button variant="outline" disabled={selectionDisabled} onClick={() => setConfirmation("cleanup")}>Solicitar limpieza</Button>}
            </div>
          </CardContent>
        </Card>
      )}
      {visibleSession && isArchivedImport(visibleSession) && (
        <p className="text-sm text-[#a1a1aa]">La limpieza elimina objetos temporales de R2. La sesión y su inventario se conservan como historial.</p>
      )}
      {(editable || reviewOriginals) && (
        <Card className="border-[#27272a] bg-[#0c0c0f]">
          <CardHeader>
            <CardTitle className="text-base">{transferComplete ? "Archivos originales" : selectedId ? "Recuperar archivos de la sesión" : "Seleccionar archivos DICOM"}</CardTitle>
            {reviewOriginals && (
              <p className="text-sm text-[#a1a1aa]">Selecciona la carpeta del estudio para abrir la vista previa local.</p>
            )}
            {selectedId && !transferComplete && (
              <p className="text-sm text-[#a1a1aa]">Agrega los archivos originales para recuperar las entradas pendientes. También puedes confirmar cargas anteriores.</p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <section
              ref={dropArea}
              tabIndex={reviewOriginals ? -1 : undefined}
              aria-label="Área para soltar archivos DICOM"
              aria-busy={readingSelection}
              onDragOver={dragFiles}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDraggingFiles(false);
              }}
              onDrop={dropFiles}
              className={`flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${draggingFiles ? "border-[#a78bfa] bg-[#241935]" : "border-[#3f3f46] bg-[#121215]"}`}
            >
              <span className="rounded-xl bg-[#201831] p-3 text-[#c4b5fd]">
                <FolderOpen className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-medium">{draggingFiles ? "Suelta aquí los archivos" : "Arrastra una carpeta o archivos DICOM"}</p>
                <p className="mt-1 text-xs text-[#a1a1aa]">Puedes agregar varias carpetas. Se incluyen sus subcarpetas.</p>
              </div>
              <input
                ref={fileInput}
                aria-label="Seleccionar archivos"
                type="file"
                multiple
                hidden
                disabled={selectionDisabled}
                onChange={(event) => {
                  selectFiles(Array.from(event.target.files ?? [], (file) => ({ file, path: file.name })));
                  event.target.value = "";
                }}
              />
              <div className="flex flex-wrap justify-center gap-2">
                {directoryPicker && (
                  <Button type="button" variant="secondary" size="sm" disabled={selectionDisabled} onClick={pickFolder}>
                    Seleccionar carpeta
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" disabled={selectionDisabled} onClick={() => fileInput.current?.click()}>
                  Seleccionar archivos
                </Button>
              </div>
            </section>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#27272a] bg-[#121215] p-3">
              <div>
                <p role="status" className="text-sm font-medium">
                  {readingSelection ? "Leyendo archivos…" : `${selection.length} archivos seleccionados`}
                </p>
                <p className="text-xs text-[#a1a1aa]">{bytes(selectedBytes)} en total · máximo {bytes(limits.max_total_bytes)} por sesión</p>
              </div>
              {selection.length > 0 && (
                <Button variant="outline" size="sm" disabled={selectionDisabled} onClick={() => { setReviewOpen(false); setSelection([]); }}>Vaciar selección</Button>
              )}
            </div>
            {selection.length > 0 && (
              <ul aria-label="Archivos seleccionados" className="max-h-40 space-y-1 overflow-auto rounded border border-[#27272a] p-3 text-xs text-[#a1a1aa]">
                {selection.slice(0, 100).map(({ file, path }, index) => (
                  <li key={`${path}:${file.size}:${index}`} className="break-all">{path} · {bytes(file.size)}</li>
                ))}
                {selection.length > 100 && <li>Y {selection.length - 100} archivos adicionales.</li>}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {selection.length > 0 && !transferComplete && (
                <Button variant="outline" disabled={selectionDisabled || reviewOpen} onClick={() => setReviewOpen(true)}>
                  Previsualizar TC y máscaras
                </Button>
              )}
              {!transferComplete && (
                <Button disabled={selectionDisabled || (!selectedId && !selection.length)} onClick={() => setUploadConfirmation(true)}>
                  {selectedId ? "Reanudar o confirmar cargas" : "Continuar con la carga"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
      {(editable || (transferComplete && canWrite)) && reviewOpen && previewFiles.length > 0 && (
        <Suspense fallback={<StudyLoading label="Abriendo vista previa…" />}>
          <DicomLocalReview files={previewFiles} expectedStudy={study.study_instance_uid} onClose={() => setReviewOpen(false)} />
        </Suspense>
      )}
      {busy && <Button variant="outline" className="self-start" onClick={() => controller.current?.abort()}>Detener operación</Button>}
      {selectedId && visibleSession && (
        <Card className="border-[#27272a] bg-[#0c0c0f]">
          <CardHeader><CardTitle className="text-base">Inventario de archivos</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {reviewOriginals && selection.length > 0 && inventory.data && (
              <p role="status" className="text-sm text-[#a1a1aa]">
                {originalMatch?.selection !== selection
                  ? "Cotejando archivos originales…"
                  : originalMatch.names
                    ? `${Object.keys(originalMatch.names).length} de ${slots.length} archivos con nombre original vinculado.`
                    : "No se pudieron cotejar los archivos originales."}
              </p>
            )}
            {inventory.isError ? (
              <StudyReadError error={inventory.error} retry={() => void inventory.refetch()} label="Reintentar inventario" />
            ) : inventory.isPending && !busy ? (
              <StudyLoading label="Consultando inventario…" />
            ) : slots.length === 0 ? (
              <p className="text-sm text-[#a1a1aa]">Aún no hay archivos registrados.</p>
            ) : (
              <>
                <ul aria-label="Inventario de archivos" className="divide-y divide-[#27272a]">
                  {slots.slice((filePage - 1) * 20, filePage * 20).map((slot, index) => {
                    const number = (filePage - 1) * 20 + index + 1;
                    const originalName = originalMatch?.selection === selection ? originalMatch.names?.[slot.id] : undefined;
                    const label = slot.original_filename ?? originalName ?? localNames[slot.id] ?? `Archivo ${number}`;
                    return (
                      <li key={slot.id} className="grid gap-2 py-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <p className="break-all text-sm">{label}</p>
                          <p className="text-xs text-[#a1a1aa]">{bytes(slot.declared_size)} · Intento {slot.upload_attempt}/{limits.max_upload_attempts}</p>
                          <details className="mt-1 text-xs text-[#a1a1aa]">
                            <summary className="w-fit cursor-pointer">Identificador técnico</summary>
                            <p className="break-all font-mono">{slot.id}</p>
                          </details>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm">{fileLabels[slot.state]} · {slot.transport_verified ? "Integridad verificada" : "Integridad pendiente"}</p>
                          <p className="text-xs text-[#a1a1aa]">{dicomLabels[slot.dicom_status]}</p>
                          <progress aria-label={`Progreso de ${label}`} max={slot.declared_size} value={slot.transport_verified ? slot.declared_size : progress[slot.id] ?? 0} className="h-2 w-full accent-[#a78bfa]" />
                          {fileErrors[slot.id] && <p className="text-xs text-[#fca5a5]">{fileErrors[slot.id]}</p>}
                          {!!slot.result_codes?.length && <p className="break-all text-xs text-[#fca5a5]">{slot.result_codes.join(", ")}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <PaginationBar page={filePage} size={20} total={slots.length} itemLabel="archivos" onPageChange={setFilePage} />
              </>
            )}
          </CardContent>
        </Card>
      )}
      <AlertDialog open={confirmation !== null} onOpenChange={(open) => { if (!open) setConfirmation(null); }}><AlertDialogContent><AlertDialogTitle>{confirmation === "cancel" ? "Cancelar sesión de importación" : "Solicitar limpieza de archivos temporales"}</AlertDialogTitle><AlertDialogDescription>{confirmation === "cancel" ? "Se cerrará la sesión y dejará de admitir cargamentos. Los archivos temporales podrán limpiarse posteriormente." : "Se solicitará al servidor la limpieza del almacenamiento temporal de esta sesión cerrada. Puede ser necesario repetirla después del plazo de seguridad."}</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Volver</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={closeSession}>Confirmar</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      <AlertDialog open={uploadConfirmation} onOpenChange={setUploadConfirmation}><AlertDialogContent><AlertDialogTitle>{selectedId ? "¿Deseas continuar con la carga?" : "¿Deseas cargar estos archivos?"}</AlertDialogTitle><AlertDialogDescription>{selectedId ? `Se revisará la sesión ${selectedId}. ${selection.length ? `Hay ${selection.length} archivos seleccionados (${bytes(selectedBytes)}).` : "Se comprobarán primero las cargas pendientes."} Los archivos nuevos se enviarán directamente al almacenamiento privado y el servidor verificará su tamaño e integridad.` : `Se creará una sesión para ${selection.length} archivos, con un total de ${bytes(selectedBytes)}. El navegador calculará su huella y luego se enviarán directamente al almacenamiento privado. Esta acción no clasificará los archivos como DICOM válidos.`}</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Revisar selección</AlertDialogCancel><AlertDialogAction onClick={() => { setUploadConfirmation(false); startTransfer(); }}>{selectedId ? "Continuar" : "Crear sesión y cargar"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

export function RadiologistDicomImportsPage() {
  const { studyId = "" } = useParams<{ studyId: string }>();
  const id = studyId.toLowerCase();
  const { user, isAuthenticated } = useAuth();
  const detail = useAssignedStudyQuery(id);
  if (!isAuthenticated || !canReadStudies(user, "RADIOLOGIST")) return <StudyAccessDenied />;
  if (!isStudyId(id)) return <Alert variant="destructive"><AlertDescription>El identificador del estudio no es válido.</AlertDescription></Alert>;
  if (detail.isError) return <StudyReadError error={detail.error} retry={() => void detail.refetch()} label="Reintentar estudio" />;
  if (!detail.data) return <StudyLoading label="Consultando estudio…" />;
  return <ImportWorkspace key={`${user!.id}:${id}`} study={detail.data} userId={user!.id} canWrite={canUpdateStudy(user, detail.data)} />;
}

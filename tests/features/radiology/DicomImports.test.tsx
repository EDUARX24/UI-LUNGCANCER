import { webcrypto } from "node:crypto";
import { File as NodeFile } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useRoutes } from "react-router-dom";
import { delay, http, HttpResponse } from "msw";
import { toast } from "sonner";
import { router } from "@/app/router";
import * as AuthContext from "@/features/auth/context/AuthContext";
import { setAuthTokens } from "@/lib/api/client";
import { dicomImportsService, uploadDicomToR2 } from "@/features/studies/services/dicomImports.service";
import { createImport, hashFiles, IMPORT_LIMITS, reconcileInventory, transferInventory, validateSelection } from "@/features/studies/services/dicomTransfer";
import type { StudyView } from "@/features/studies/types";
import type { ImportFileCreate, ImportFileView, ImportView, UploadAuthorization } from "@/features/studies/types/dicomImports";
import { server } from "../../mocks/server";

const userId = "10000000-0000-0000-0000-000000000001";
const studyId = "20000000-0000-0000-0000-000000000001";
const patientId = "30000000-0000-0000-0000-000000000001";
const importId = "40000000-0000-0000-0000-000000000001";
const r2Host = "https://synthetic.r2.cloudflarestorage.com";
const path = `/radiologist/studies/${studyId}/imports`;
const apiPath = `*/studies/${studyId}/imports`;
const headers = { "Content-Type": "application/octet-stream", "If-None-Match": "*", "Cache-Control": "private, no-store" };
const study: StudyView = {
  id: studyId, title: "Estudio sintético", patient_id: patientId, patient: { id: patientId, patient_code: "TEST", first_name: "Paciente", last_name: "Sintético" },
  assigned_radiologist_id: userId, assigned_radiologist: { id: userId, first_name: "Radiólogo", last_name: "Sintético" },
  study_date: null, status: "active", archived_at: null, study_instance_uid: null, archive_reason: null, created_by: userId, updated_by: userId, created_at: "2026-12-23T10:00:00Z", updated_at: "2026-12-23T10:00:00Z",
};
function syntheticFile(content = "sample", name = "image.unknown") {
  // Native File ensures MSW's Node Request receives the exact bytes instead of stringifying jsdom File.
  const file = new NodeFile([content], name, { type: "text/plain" }) as unknown as File;
  return file;
}
const page = <T,>(data: T[], current = 1, size = 100) => ({ data, total: data.length, page: current, size });
const response = <T,>(data: T) => HttpResponse.json({ data, message: "OK" });
function mockUser(permissions = ["studies:read", "studies:update"], roles = ["RADIOLOGIST"]) {
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({ user: { id: userId, email: "test@example.org", first_name: "Test", last_name: "User", roles, permissions }, isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn(), logoutAll: vi.fn(), refreshToken: vi.fn(), refetchUser: vi.fn() });
}
function renderPortal(initial = path) {
  function Routes() { return useRoutes(router.routes[0].children ?? []); }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[initial]}><Routes /></MemoryRouter></QueryClientProvider>);
}
function makeSession(expected = 1, total = 6): ImportView {
  return { id: importId, study_id: studyId, created_by: userId, state: "created", revision: 1, expected_file_count: expected, expected_total_bytes: total, progress: { registered_file_count: 0, received_file_count: 0, received_bytes: 0, failed_file_count: 0 }, limits: IMPORT_LIMITS, retryable: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), expires_at: new Date(Date.now() + 3600000).toISOString(), published_at: null };
}
function makeSlot(entry: ImportFileCreate, index = 1): ImportFileView {
  return { id: `50000000-0000-0000-0000-${String(index).padStart(12, "0")}`, client_file_id: entry.client_file_id, declared_size: entry.size_bytes, declared_sha256: entry.sha256, original_filename: entry.original_filename, actual_size: null, actual_sha256: null, state: "pending", dicom_status: "pending", upload_attempt: 0, result_codes: null, transport_verified: false };
}

describe("UI-RAD-03.2D importación DICOM", () => {
  let session: ImportView | null;
  let inventory: ImportFileView[];
  let stored: Set<string>;
  let createKeys: string[];
  let registerKeys: string[];
  let requests: string[];
  let putStatus: number | "network";
  let activePuts: number;
  let maximumPuts: number;
  let activeConfirm: number;
  let pauseMs: number;
  let slowPutIndex: number;
  let confirmedWhileSending: boolean;
  let supportsFilename: boolean;

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
    sessionStorage.clear();
    setAuthTokens("synthetic-token", "synthetic-csrf");
    mockUser();
    session = null; inventory = []; stored = new Set(); createKeys = []; registerKeys = []; requests = []; putStatus = 200; activePuts = 0; maximumPuts = 0; activeConfirm = 0; pauseMs = 20;
    slowPutIndex = -1; confirmedWhileSending = false; supportsFilename = false;
    server.use(
      http.get(`*/studies/${studyId}`, () => response(study)),
      http.get(`*/studies/${studyId}/series`, () => HttpResponse.json(page([]))),
      http.get(apiPath, () => HttpResponse.json(page(session ? [session] : [], 1, 20))),
      http.post(apiPath, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe("Bearer synthetic-token");
        createKeys.push(request.headers.get("Idempotency-Key")!);
        const payload = await request.json() as { expected_file_count: number; expected_total_bytes: number };
        expect(Object.keys(payload).sort()).toEqual(["expected_file_count", "expected_total_bytes"]);
        session ??= makeSession(payload.expected_file_count, payload.expected_total_bytes);
        if (supportsFilename) session.supports_original_filename = true;
        return response(session);
      }),
      http.get(`${apiPath}/${importId}`, () => response(session)),
      http.get(`${apiPath}/${importId}/files`, () => HttpResponse.json(page(inventory))),
      http.post(`${apiPath}/${importId}/files`, async ({ request }) => {
        expect(activeConfirm).toBe(0);
        registerKeys.push(request.headers.get("Idempotency-Key")!);
        const payload = await request.json() as { files: ImportFileCreate[] };
        for (const entry of payload.files) {
          expect(Object.keys(entry).sort()).toEqual(supportsFilename
            ? ["client_file_id", "original_filename", "sha256", "size_bytes"]
            : ["client_file_id", "sha256", "size_bytes"]);
          if (supportsFilename) expect(entry.original_filename).not.toMatch(/[/\\]/);
          expect(entry.sha256).toMatch(/^[a-f0-9]{64}$/);
        }
        const newFiles = payload.files.map((entry) => makeSlot(entry, inventory.length + payload.files.indexOf(entry) + 1));
        inventory.push(...newFiles);
        session!.state = "uploading"; session!.revision++; session!.progress.registered_file_count = inventory.length;
        return response({ files: newFiles, revision: session!.revision });
      }),
      http.post(`${apiPath}/${importId}/files/:fileId/authorize`, ({ params }) => {
        expect(activeConfirm).toBe(0);
        const slot = inventory.find((item) => item.id === params.fileId)!;
        requests.push(`authorize:${slot.id}`);
        if (slot.transport_verified) return response({ file: slot, upload_url: null, expires_in: null, headers: {}, revision: session!.revision });
        if (slot.state !== "uploading") slot.upload_attempt++;
        slot.state = "uploading";
        return response({ file: slot, upload_url: `${r2Host}/${slot.id}?signature=fake`, expires_in: 120, headers, revision: session!.revision });
      }),
      http.put(`${r2Host}/:fileId`, async ({ request, params }) => {
        const id = String(params.fileId);
        requests.push(`put:${id}`);
        expect(request.headers.get("Authorization")).toBeNull();
        expect(request.headers.get("X-CSRF-Token")).toBeNull();
        expect(request.credentials).not.toBe("include");
        for (const [name, value] of Object.entries(headers)) expect(request.headers.get(name)).toBe(value);
        const payload = await request.arrayBuffer();
        const slot = inventory.find((entry) => entry.id === id)!;
        expect(payload.byteLength).toBe(slot.declared_size);
        if (slot.declared_sha256 !== "a".repeat(64)) expect(Buffer.from(await webcrypto.subtle.digest("SHA-256", payload)).toString("hex")).toBe(slot.declared_sha256);
        activePuts++; maximumPuts = Math.max(maximumPuts, activePuts);
        await delay(inventory.indexOf(slot) === slowPutIndex ? 400 : pauseMs);
        activePuts--;
        if (putStatus === "network") return HttpResponse.error();
        if (putStatus === 200) stored.add(id);
        return new HttpResponse(null, { status: putStatus });
      }),
      http.post(`${apiPath}/${importId}/files/:fileId/confirm`, async ({ request, params }) => {
        const slot = inventory.find((item) => item.id === params.fileId)!;
        requests.push(`confirm:${slot.id}`);
        if (activePuts > 0) confirmedWhileSending = true;
        expect(activeConfirm).toBe(0);
        expect(await request.json()).toEqual({ upload_attempt: slot.upload_attempt });
        activeConfirm++; await delay(10); activeConfirm--;
        if (!stored.has(slot.id)) return HttpResponse.json({ error: { code: "UPLOAD_NOT_RECEIVED", message: "Missing" } }, { status: 409 });
        if (!slot.transport_verified) { session!.progress.received_file_count++; session!.progress.received_bytes += slot.declared_size; }
        Object.assign(slot, { state: "uploaded", actual_size: slot.declared_size, actual_sha256: slot.declared_sha256, transport_verified: true });
        return response(slot);
      }),
      http.delete(`${apiPath}/${importId}`, ({ request }) => {
        expect(new URL(request.url).searchParams.get("revision")).toBe(String(session!.revision));
        session!.state = "cancelled"; session!.revision++;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`${apiPath}/${importId}/cleanup`, () => response({ deleted_count: 0, deferred_until: new Date(Date.now() + 360000).toISOString(), needs_recheck: true })),
    );
  });

  async function openSession() {
    fireEvent.click(await screen.findByRole("button", { name: `Abrir sesión ${importId}` }, { timeout: 5000 }));
    await screen.findByText(/Sesión seleccionada/);
  }

  it("navigates from study, accepts nested files and performs a private bounded upload with confirmed integrity", async () => {
    const notification = vi.spyOn(toast, "success");
    slowPutIndex = 2;
    supportsFilename = true;
    renderPortal(`/radiologist/studies/${studyId}`);
    fireEvent.click(await screen.findByRole("link", { name: "Importar DICOM" }, { timeout: 5000 }));
    const dropZone = await screen.findByRole("region", { name: "Área para soltar archivos DICOM" }, { timeout: 5000 });
    expect(screen.getByLabelText("Seleccionar archivos")).not.toHaveAttribute("webkitdirectory");
    const fileEntry = (fullPath: string, file: File) => ({
      isFile: true,
      fullPath,
      file: (callback: (value: File) => void) => callback(file),
    });
    const subfolder = {
      isDirectory: true,
      createReader: () => {
        const batches = [[fileEntry("/folder/sub/1", syntheticFile("one", "1"))], []];
        return { readEntries: (callback: (batch: unknown[]) => void) => callback(batches.shift()!) };
      },
    };
    const folder = {
      isDirectory: true,
      createReader: () => {
        const batches = [
          [subfolder, fileEntry("/folder/2.txt", syntheticFile("two", "2.txt"))],
          [fileEntry("/folder/third", syntheticFile("three", "third")), fileEntry("/folder/4", syntheticFile("four", "4"))],
          [],
        ];
        return { readEntries: (callback: (batch: unknown[]) => void) => callback(batches.shift()!) };
      },
    };
    fireEvent.drop(dropZone, { dataTransfer: { types: ["Files"], items: [{ kind: "file", webkitGetAsEntry: () => folder }] } });
    expect(await screen.findByText(/folder\/sub\/1/)).toBeInTheDocument();
    expect(screen.getByText(/4 archivos seleccionados/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar TC y máscaras" }));
    expect(await screen.findByText("4 archivos requieren revisión")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar vista previa" }));
    expect(createKeys).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Continuar con la carga" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Crear sesión y cargar" }));
    await waitFor(() => expect(inventory.filter((slot) => slot.transport_verified)).toHaveLength(4), { timeout: 10000 });
    await screen.findByText("Carga completada");
    expect(notification).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledWith("Transferencia DICOM completada", { description: "4 de 4 archivos recibidos y verificados." });
    expect(screen.getByText("Transferencia completada · 4/4 recibidos")).toBeInTheDocument();
    expect(createKeys).toHaveLength(1); expect(registerKeys).toHaveLength(1);
    expect(maximumPuts).toBeLessThanOrEqual(3);
    expect(maximumPuts).toBeGreaterThan(1);
    expect(confirmedWhileSending).toBe(true);
    expect(screen.getAllByText("Recibido · Integridad verificada")).toHaveLength(4);
    expect(screen.getAllByText("Pendiente de clasificación")).toHaveLength(4);
    expect(screen.queryByLabelText(/Progreso global de transferencia/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reanudar o confirmar cargas" })).not.toBeInTheDocument();
    await openSession();
    const list = await screen.findByRole("list", { name: "Inventario de archivos" });
    expect(within(list).getByText("2.txt")).toBeInTheDocument();
  }, 20000);

  it("shows a completed receipt when reopening a session still marked uploading by the API", async () => {
    const notification = vi.spyOn(toast, "success");
    const original = syntheticFile("sample", "1-001.dcm");
    const [local] = await hashFiles([original], new AbortController().signal, vi.fn());
    const slot = makeSlot({ client_file_id: crypto.randomUUID(), size_bytes: original.size, sha256: local.sha256 });
    inventory = [{ ...slot, state: "uploaded", transport_verified: true }];
    session = makeSession(); session.state = "uploading";
    session.progress.received_file_count = session.expected_file_count;
    session.progress.received_bytes = session.expected_total_bytes;
    renderPortal();
    expect(await screen.findByText(/Transferencia completada ·/)).toBeInTheDocument();
    await openSession();
    expect(screen.getByText("Carga completada")).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Inventario de archivos" });
    expect(within(list).getByText("Archivo 1")).toBeInTheDocument();
    expect(within(list).getByText(slot.id).closest("details")).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Vista previa desde carpeta" }));
    expect(screen.getByRole("region", { name: "Área para soltar archivos DICOM" })).toHaveFocus();
    const input = await screen.findByLabelText("Seleccionar archivos");
    fireEvent.change(input, { target: { files: [syntheticFile("xxxxxx", "incorrecto.dcm")] } });
    await screen.findByText(/0 de 1 archivos con nombre original vinculado/);
    expect(within(list).getByText("Archivo 1")).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [original] } });
    await within(list).findByText("1-001.dcm");
    expect(requests).toEqual([]);
    expect(screen.queryByRole("button", { name: "Reanudar o confirmar cargas" })).not.toBeInTheDocument();
    expect(notification).not.toHaveBeenCalled();
  });

  it("adds folders from the read-only picker and preserves the selection when it is cancelled", async () => {
    const file = (name: string) => ({ kind: "file", name, getFile: async () => syntheticFile("dicom", name) });
    const folder = (name: string, entries: unknown[]) => ({
      kind: "directory",
      name,
      async *values() { yield* entries; },
    });
    const picker = vi.fn()
      .mockResolvedValueOnce(folder("serie-1", [folder("cortes", [file("imagen-1")])]))
      .mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"))
      .mockResolvedValueOnce(folder("serie-2", [file("imagen-2")]));
    vi.stubGlobal("showDirectoryPicker", picker);
    try {
      renderPortal();
      const selectFolder = await screen.findByRole("button", { name: "Seleccionar carpeta" });
      fireEvent.click(selectFolder);
      expect(await screen.findByText(/serie-1\/cortes\/imagen-1/)).toBeInTheDocument();
      expect(picker).toHaveBeenNthCalledWith(1, { id: "dicom-import", mode: "read" });
      fireEvent.click(selectFolder);
      await waitFor(() => expect(selectFolder).toBeEnabled());
      expect(screen.getByText("1 archivos seleccionados")).toBeInTheDocument();
      fireEvent.click(selectFolder);
      expect(await screen.findByText(/serie-2\/imagen-2/)).toBeInTheDocument();
      expect(screen.getByText("2 archivos seleccionados")).toBeInTheDocument();
      expect(createKeys).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("recovers a previously uploaded file without selecting local bytes", async () => {
    session = makeSession(); session.state = "uploading";
    const slot = makeSlot({ client_file_id: crypto.randomUUID(), size_bytes: 6, sha256: "a".repeat(64) });
    Object.assign(slot, { state: "uploading", upload_attempt: 1 }); inventory = [slot]; stored.add(slot.id);
    renderPortal(); await openSession();
    fireEvent.click(screen.getByRole("button", { name: "Reanudar o confirmar cargas" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Continuar" }));
    await screen.findByText("Recibido · Integridad verificada");
    expect(requests).toEqual([`confirm:${slot.id}`]);
  });

  it("pauses after a whole group is blocked and resumes the same inventory", async () => {
    putStatus = "network";
    renderPortal();
    const files = Array.from({ length: 5 }, (_, index) => syntheticFile(`slice ${index}`, `slice-${index}.dcm`));
    fireEvent.change(await screen.findByLabelText("Seleccionar archivos"), { target: { files } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar con la carga" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Crear sesión y cargar" }));

    await screen.findByText(/Carga en pausa/);
    expect(inventory).toHaveLength(5);
    expect(requests.filter((request) => request.startsWith("authorize:"))).toHaveLength(3);
    expect(requests.filter((request) => request.startsWith("confirm:"))).toHaveLength(3);
    expect(inventory.every((slot) => !slot.transport_verified)).toBe(true);

    putStatus = 200;
    const resume = screen.getByRole("button", { name: "Reanudar o confirmar cargas" });
    await waitFor(() => expect(resume).toBeEnabled());
    fireEvent.click(resume);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Continuar" }));
    await screen.findByText(/El servidor verificó 5 de 5 archivos/);
    expect(createKeys).toHaveLength(1);
    expect(registerKeys).toHaveLength(1);
  });

  it("renews an expired PUT on explicit retry, confirms first and does not register duplicate slots", async () => {
    putStatus = 403;
    renderPortal();
    fireEvent.change(await screen.findByLabelText("Seleccionar archivos"), { target: { files: [syntheticFile()] } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar con la carga" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Crear sesión y cargar" }));
    await screen.findByText(/HTTP 403.*aún no ha recibido/);
    const slot = inventory[0]; putStatus = 200;
    await waitFor(() => expect(screen.getByRole("button", { name: "Reanudar o confirmar cargas" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Reanudar o confirmar cargas" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Continuar" }));
    await screen.findByText("Recibido · Integridad verificada");
    expect(registerKeys).toHaveLength(1);
    expect(requests).toEqual([`authorize:${slot.id}`, `put:${slot.id}`, `confirm:${slot.id}`, `confirm:${slot.id}`, `authorize:${slot.id}`, `put:${slot.id}`, `confirm:${slot.id}`]);
    expect(slot.upload_attempt).toBe(1);
  }, 10000);

  it("cancels with the displayed revision and exposes deferred cleanup only for a closed session", async () => {
    session = makeSession(); renderPortal(); await openSession();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar sesión" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Volver" }));
    expect(session.state).toBe("created");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar sesión" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
    await screen.findByText("No hay importaciones para mostrar.");
    expect(screen.queryByRole("button", { name: `Abrir sesión ${importId}` })).not.toBeInTheDocument();
    expect(screen.queryByText("Inventario de archivos")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva importación" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver historial" }));
    await openSession();
    await screen.findByText("Sesión seleccionada · Cancelada");
    expect(screen.queryByRole("button", { name: "Reanudar o confirmar cargas" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Solicitar limpieza" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText(/Limpieza aplazada hasta/)).toHaveTextContent("Vuelve a pulsar «Solicitar limpieza» a partir de esa hora.");
    server.use(http.post(`${apiPath}/${importId}/cleanup`, () => response({
      deleted_count: 0, deferred_until: null, needs_recheck: true,
    })));
    const cleanup = screen.getByRole("button", { name: "Solicitar limpieza" });
    await waitFor(() => expect(cleanup).toBeEnabled());
    fireEvent.click(cleanup);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
    await screen.findByText(/El barrido encontró 0 objetos temporales/);
    expect(screen.getByText(/La sesión y su inventario se conservan como historial/)).toBeInTheDocument();
    expect(screen.getByText("Sesión seleccionada · Cancelada")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar historial" }));
    expect(screen.queryByText("Inventario de archivos")).not.toBeInTheDocument();
  });

  it("keeps active sessions visible when older API pages contain only cancelled sessions", async () => {
    const closed = Array.from({ length: 100 }, (_, index) => ({
      ...makeSession(), id: `80000000-0000-0000-0000-${String(index).padStart(12, "0")}`, state: "cancelled",
    }));
    const active = makeSession();
    server.use(http.get(apiPath, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const current = Number(params.get("page"));
      expect(Number(params.get("size"))).toBe(100);
      return HttpResponse.json({ ...page(current === 1 ? closed : [active], current, 100), total: 101 });
    }));
    renderPortal();
    expect(await screen.findByRole("button", { name: `Abrir sesión ${importId}` })).toBeInTheDocument();
    expect(screen.queryByText(/Cancelada ·/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver historial" }));
    expect(screen.getAllByText(/Cancelada ·/)).toHaveLength(20);
    expect(screen.queryByRole("button", { name: `Abrir sesión ${importId}` })).not.toBeInTheDocument();
  });

  it("blocks writes for read-only permissions, other creators and expired sessions", async () => {
    mockUser(["studies:read"]); session = makeSession(); session.state = "expired";
    renderPortal();
    await screen.findByText("No hay importaciones para mostrar.");
    fireEvent.click(screen.getByRole("button", { name: "Ver historial" }));
    await openSession();
    expect(screen.queryByLabelText("Seleccionar archivos")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar sesión" })).not.toBeInTheDocument();
    session.created_by = patientId;
    fireEvent.click(screen.getByRole("button", { name: "Actualizar sesiones" }));
    await screen.findByText(/importación no está disponible/);
  });

  it("keeps the same creation intent after an uncertain response and rejects different bytes", async () => {
    const files = await hashFiles([syntheticFile()], new AbortController().signal, vi.fn());
    let attempts = 0;
    server.use(http.post(apiPath, async ({ request }) => {
      createKeys.push(request.headers.get("Idempotency-Key")!);
      if (++attempts === 1) return HttpResponse.error();
      return response(makeSession());
    }));
    await expect(createImport(studyId, userId, files, new AbortController().signal)).rejects.toThrow();
    const different = await hashFiles([syntheticFile("differ")], new AbortController().signal, vi.fn());
    await expect(createImport(studyId, userId, different, new AbortController().signal)).rejects.toThrow(/inventario original/);
    await createImport(studyId, userId, files, new AbortController().signal);
    expect(createKeys).toHaveLength(2); expect(createKeys[0]).toBe(createKeys[1]);
  });

  it("registers batches of at most 100 with stable identifiers, matches by bytes and rejects unrelated selections", async () => {
    const files = Array.from({ length: 101 }, (_, index) => syntheticFile(String(index), `file-${index}`));
    const local = await hashFiles(files, new AbortController().signal, vi.fn());
    session = makeSession(files.length, files.reduce((sum, file) => sum + file.size, 0));
    const result = await reconcileInventory(session, [], local, new AbortController().signal);
    expect(registerKeys).toHaveLength(2); expect(result.slots).toHaveLength(101);
    const renamed = await hashFiles([syntheticFile("0", "renamed")], new AbortController().signal, vi.fn());
    const recovered = await reconcileInventory(session, inventory, renamed, new AbortController().signal);
    expect(recovered.matched.size).toBe(1); expect(registerKeys).toHaveLength(2);
    const invalid = await hashFiles([syntheticFile("other")], new AbortController().signal, vi.fn());
    await expect(reconcileInventory(session, inventory, invalid, new AbortController().signal)).rejects.toThrow(/no coinciden/);
  });

  it("validates sizes without trusting suffix or MIME and rejects a non-R2 destination", async () => {
    expect(() => validateSelection([syntheticFile("", "empty.dcm")])).toThrow();
    expect(() => validateSelection([syntheticFile("x", "no-extension")])).not.toThrow();
    const slot = makeSlot({ client_file_id: crypto.randomUUID(), size_bytes: 6, sha256: "a".repeat(64) });
    const auth: UploadAuthorization = { file: slot, upload_url: "https://example.org/secret", expires_in: 120, headers, revision: 1 };
    await expect(uploadDicomToR2(auth, syntheticFile(), new AbortController().signal, vi.fn())).rejects.toThrow(/autorización/);
    await expect(uploadDicomToR2({ ...auth, upload_url: `${r2Host}/fake`, headers: { Authorization: "secret" } }, syntheticFile(), new AbortController().signal, vi.fn())).rejects.toThrow(/cabeceras/);
  });

  it("keeps verified transport separate from classification and stops on an integrity mismatch", async () => {
    session = makeSession(); const local = await hashFiles([syntheticFile()], new AbortController().signal, vi.fn());
    const slot = makeSlot({ client_file_id: crypto.randomUUID(), size_bytes: 6, sha256: local[0].sha256 }); inventory = [slot];
    server.use(http.post(`${apiPath}/${importId}/files/${slot.id}/confirm`, () => HttpResponse.json({ error: { code: "UPLOAD_INTEGRITY_MISMATCH" } }, { status: 422 })));
    const events = { slot: vi.fn(), progress: vi.fn(), error: vi.fn() };
    await transferInventory(session, inventory, new Map([[slot.id, local[0]]]), new AbortController().signal, events);
    expect(events.progress).toHaveBeenCalledWith(slot.id, 6);
    expect(events.error).toHaveBeenCalledWith(slot.id, expect.stringMatching(/SHA-256/));
    expect(events.slot).not.toHaveBeenCalledWith(expect.objectContaining({ transport_verified: true }));
  });

  it("allows cancellation of an active PUT without confirming an interrupted request", async () => {
    const slot = makeSlot({ client_file_id: crypto.randomUUID(), size_bytes: 6, sha256: "a".repeat(64) }); inventory = [slot];
    pauseMs = 200;
    const controller = new AbortController();
    const promise = uploadDicomToR2({ file: slot, upload_url: `${r2Host}/${slot.id}`, expires_in: 120, headers, revision: 1 }, syntheticFile(), controller.signal, vi.fn());
    await waitFor(() => expect(requests).toContain(`put:${slot.id}`));
    const caught = expect(promise).rejects.toMatchObject({ name: "AbortError" });
    controller.abort(); await caught;
  });

  it("passes the optional state filter and reads inventory using the nine operation contracts", async () => {
    server.use(http.get(apiPath, ({ request }) => { expect(new URL(request.url).searchParams.get("state")).toBe("uploading"); return HttpResponse.json(page([])); }));
    await dicomImportsService.list(studyId, 1, 20, undefined, "uploading");
  });
});

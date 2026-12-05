import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { EntityProfileAvatar } from "@/features/profile/components/EntityProfileAvatar";
import { UsersDirectoryPage } from "@/features/admin/pages/UsersDirectoryPage";
import { UserDetailPage } from "@/features/admin/pages/UserDetailPage";
import { PatientsDirectoryPage } from "@/features/patient/pages/PatientsDirectoryPage";
import { PatientEditPage } from "@/features/patient/pages/PatientEditPage";
import { MyPatientRecordPage } from "@/features/patient/pages/MyPatientRecordPage";
import { PatientUserLinkDialog } from "@/features/patient/components/PatientUserLinkDialog";
import { setAuthTokens } from "@/lib/api/client";
import * as AuthContextModule from "@/features/auth/context/AuthContext";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function mockAdminAuth() {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user: {
      id: "admin-self-id",
      email: "admin@hospital.es",
      first_name: "Eduar",
      last_name: "Garcia",
      roles: ["ADMIN"],
    },
    isLoading: false,
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

describe("EntityProfileAvatar and Directory/Dossier Photo Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
    mockAdminAuth();
  });

  it("does not request /profile-photo when hasProfilePhoto is false or undefined, and fetches when true", async () => {
    let userPhotoRequests = 0;
    let patientPhotoRequests = 0;

    server.use(
      http.get("*/users/:userId/profile-photo", ({ params }) => {
        userPhotoRequests += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/u-${params.userId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      }),
      http.get("*/patients/:patientId/profile-photo", ({ params }) => {
        patientPhotoRequests += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/p-${params.patientId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const client = createQueryClient();
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <EntityProfileAvatar
          kind="user"
          entityId="u-1"
          hasProfilePhoto={false}
          firstName="Rodrigo"
          lastName="Zapata"
        />
        <EntityProfileAvatar
          kind="patient"
          entityId="p-1"
          firstName="Alejandra"
          lastName="Larios"
        />
      </QueryClientProvider>
    );

    expect(screen.getByText("RZ")).toBeInTheDocument();
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(userPhotoRequests).toBe(0);
    expect(patientPhotoRequests).toBe(0);

    rerender(
      <QueryClientProvider client={client}>
        <EntityProfileAvatar
          kind="user"
          entityId="u-1"
          hasProfilePhoto={true}
          firstName="Rodrigo"
          lastName="Zapata"
        />
        <EntityProfileAvatar
          kind="patient"
          entityId="p-1"
          hasProfilePhoto={true}
          firstName="Alejandra"
          lastName="Larios"
        />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("img", { name: /Fotografía de perfil de Rodrigo Zapata/i })
      ).toHaveAttribute("src", "https://r2-private.example.com/u-u-1.webp");
      expect(
        screen.getByRole("img", { name: /Fotografía de perfil de Alejandra Larios/i })
      ).toHaveAttribute("src", "https://r2-private.example.com/p-p-1.webp");
    });

    expect(userPhotoRequests).toBe(1);
    expect(patientPhotoRequests).toBe(1);
  });

  it("renders photos only for users with has_profile_photo === true in UsersDirectoryPage and UserDetailPage", async () => {
    let requestedUserIds: string[] = [];

    server.use(
      http.get("*/users", () =>
        HttpResponse.json({
          data: [
            {
              id: "usr-with-photo",
              email: "rodrigo@hospital.es",
              first_name: "Rodrigo",
              last_name: "Zapata",
              status: "active",
              email_verified_at: "2026-12-01T10:00:00Z",
              last_login_at: "2026-12-05T11:00:00Z",
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-05T11:00:00Z",
              roles: ["RADIOLOGIST"],
              has_profile_photo: true,
            },
            {
              id: "usr-no-photo",
              email: "alejandra@hospital.es",
              first_name: "Alejandra",
              last_name: "Larios",
              status: "active",
              email_verified_at: "2026-12-01T10:00:00Z",
              last_login_at: null,
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-05T11:00:00Z",
              roles: ["PATIENT"],
              has_profile_photo: false,
            },
          ],
          total: 2,
          page: 1,
          size: 10,
        })
      ),
      http.get("*/users/:userId", ({ params }) =>
        HttpResponse.json({
          id: String(params.userId),
          email: "rodrigo@hospital.es",
          first_name: "Rodrigo",
          last_name: "Zapata",
          status: "active",
          email_verified_at: "2026-12-01T10:00:00Z",
          last_login_at: "2026-12-05T11:00:00Z",
          created_at: "2026-12-01T10:00:00Z",
          updated_at: "2026-12-05T11:00:00Z",
          roles: ["RADIOLOGIST"],
          has_profile_photo: true,
        })
      ),
      http.get("*/users/:userId/profile-photo", ({ params }) => {
        requestedUserIds.push(String(params.userId));
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/users/${params.userId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const client = createQueryClient();
    const { unmount } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/admin/users"]}>
          <UsersDirectoryPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const dirAvatar = await screen.findByRole("img", {
      name: /Fotografía de perfil de Rodrigo Zapata/i,
    });
    expect(dirAvatar).toHaveAttribute(
      "src",
      "https://r2-private.example.com/users/usr-with-photo.webp"
    );
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(requestedUserIds).toEqual(["usr-with-photo"]);

    unmount();
    requestedUserIds = [];

    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/admin/users/usr-with-photo"]}>
          <Routes>
            <Route path="/admin/users/:userId" element={<UserDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const detailAvatar = await screen.findByRole("img", {
      name: /Fotografía de perfil de Rodrigo Zapata/i,
    });
    expect(detailAvatar).toHaveAttribute(
      "src",
      "https://r2-private.example.com/users/usr-with-photo.webp"
    );
  });

  it("renders patient dossier and linked user photos in PatientsDirectoryPage and PatientEditPage", async () => {
    let patientPhotoCalls = 0;

    server.use(
      http.get("*/patients", () =>
        HttpResponse.json({
          data: [
            {
              id: "pat-with-photo",
              patient_code: "PAT-000001",
              first_name: "Maria Alejandra",
              last_name: "Larios Moraga",
              birth_date: "2004-05-04",
              sex: "female",
              status: "active",
              created_at: "2026-12-01T00:31:00Z",
              updated_at: "2026-12-01T10:10:00Z",
              user_id: "usr-linked-pat",
              has_profile_photo: true,
            },
            {
              id: "pat-no-photo",
              patient_code: "PAT-000002",
              first_name: "Roberto",
              last_name: "Navarro",
              birth_date: null,
              sex: "male",
              status: "active",
              created_at: "2026-12-01T00:31:00Z",
              updated_at: "2026-12-01T10:10:00Z",
              user_id: null,
              has_profile_photo: false,
            },
          ],
          total: 2,
          page: 1,
          size: 20,
        })
      ),
      http.get("*/patients/:patientId", ({ params }) =>
        HttpResponse.json({
          id: String(params.patientId),
          patient_code: "PAT-000001",
          first_name: "Maria Alejandra",
          last_name: "Larios Moraga",
          birth_date: "2004-05-04",
          sex: "female",
          status: "active",
          created_at: "2026-12-01T00:31:00Z",
          updated_at: "2026-12-01T10:10:00Z",
          user_id: "usr-linked-pat",
          has_profile_photo: true,
        })
      ),
      http.get("*/users/:userId", ({ params }) =>
        HttpResponse.json({
          id: String(params.userId),
          email: "marialm0404@gmail.com",
          first_name: "Alejandra",
          last_name: "Larios",
          status: "active",
          email_verified_at: "2026-12-01T00:31:00Z",
          last_login_at: "2026-12-05T11:52:00Z",
          created_at: "2026-11-17T15:52:00Z",
          updated_at: "2026-12-01T10:10:00Z",
          roles: ["PATIENT"],
          has_profile_photo: true,
        })
      ),
      http.get("*/patients/:patientId/profile-photo", ({ params }) => {
        patientPhotoCalls += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/patients/${params.patientId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      }),
      http.get("*/users/:userId/profile-photo", ({ params }) =>
        HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/users/${params.userId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        })
      )
    );

    const { unmount } = render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/admin/patients"]}>
          <PatientsDirectoryPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const listPatientAvatar = await screen.findByRole("img", {
      name: /Fotografía de perfil de Maria Alejandra Larios Moraga/i,
    });
    expect(listPatientAvatar).toHaveAttribute(
      "src",
      "https://r2-private.example.com/patients/pat-with-photo.webp"
    );
    expect(screen.getByText("RN")).toBeInTheDocument();
    expect(patientPhotoCalls).toBe(1);

    unmount();

    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/admin/patients/pat-with-photo"]}>
          <Routes>
            <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const dossierAvatar = await screen.findByRole("img", {
      name: /Fotografía de perfil de Maria Alejandra Larios Moraga/i,
    });
    expect(dossierAvatar).toHaveAttribute(
      "src",
      "https://r2-private.example.com/patients/pat-with-photo.webp"
    );

    const linkedUserAvatar = await screen.findByRole("img", {
      name: /Fotografía de perfil de Alejandra Larios/i,
    });
    expect(linkedUserAvatar).toHaveAttribute(
      "src",
      "https://r2-private.example.com/users/usr-linked-pat.webp"
    );
  });

  it("falls back cleanly to initials without retrying on 403 or 503", async () => {
    let userCalls = 0;
    let patientCalls = 0;

    server.use(
      http.get("*/users/:userId/profile-photo", () => {
        userCalls += 1;
        return HttpResponse.json(
          { error: { code: "FORBIDDEN", message: "No autorizado." } },
          { status: 403 }
        );
      }),
      http.get("*/patients/:patientId/profile-photo", () => {
        patientCalls += 1;
        return HttpResponse.json(
          { error: { code: "SERVICE_UNAVAILABLE", message: "Almacenamiento no disponible." } },
          { status: 503 }
        );
      })
    );

    render(
      <QueryClientProvider client={createQueryClient()}>
        <EntityProfileAvatar
          kind="user"
          entityId="u-forbidden"
          hasProfilePhoto={true}
          firstName="Carlos"
          lastName="Mendoza"
        />
        <EntityProfileAvatar
          kind="patient"
          entityId="p-unavailable"
          hasProfilePhoto={true}
          firstName="Lucía"
          lastName="Reyes"
        />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(userCalls).toBe(1);
      expect(patientCalls).toBe(1);
    });

    expect(screen.getByText("CM")).toBeInTheDocument();
    expect(screen.getByText("LR")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("gates PATIENT own photo fetch in MyPatientRecordPage on has_profile_photo === true without calling entity photo endpoints", async () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: {
        id: "pat-user-1",
        email: "alejandra@paciente.org",
        first_name: "Alejandra",
        last_name: "Larios",
        roles: ["PATIENT"],
      },
      isLoading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
      refreshToken: vi.fn(),
      refetchUser: vi.fn(),
    });

    let hasPhotoFlag = false;
    let mePhotoCalls = 0;
    let entityPhotoCalls = 0;

    server.use(
      http.get("*/patients/me", () =>
        HttpResponse.json({
          id: "pat-me-1",
          patient_code: "PAT-000010",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1985-04-10",
          sex: "female",
          status: "active",
          created_at: "2026-12-01T10:00:00Z",
          updated_at: "2026-12-05T10:00:00Z",
          user_id: "pat-user-1",
          has_profile_photo: hasPhotoFlag,
        })
      ),
      http.get("*/users/me/profile-photo", () => {
        mePhotoCalls += 1;
        return HttpResponse.json({
          data: {
            url: "https://r2-private.example.com/me-alejandra.webp",
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      }),
      http.get("*/users/:userId/profile-photo", () => {
        entityPhotoCalls += 1;
        return HttpResponse.json({}, { status: 403 });
      }),
      http.get("*/patients/:patientId/profile-photo", () => {
        entityPhotoCalls += 1;
        return HttpResponse.json({}, { status: 403 });
      })
    );

    const { unmount } = render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/my-record"]}>
          <MyPatientRecordPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findByRole("heading", { name: "Alejandra Larios" });
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(mePhotoCalls).toBe(0);
    expect(entityPhotoCalls).toBe(0);

    unmount();
    hasPhotoFlag = true;

    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/my-record"]}>
          <MyPatientRecordPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const ownImg = await screen.findByRole("img", {
      name: /Fotografía de perfil de Alejandra Larios/i,
    });
    expect(ownImg).toHaveAttribute("src", "https://r2-private.example.com/me-alejandra.webp");
    expect(mePhotoCalls).toBe(1);
    expect(entityPhotoCalls).toBe(0);
  });

  it("loads candidate avatars in PatientUserLinkDialog only when has_profile_photo === true", async () => {
    const requestedUserIds: string[] = [];

    server.use(
      http.get("*/users", () =>
        HttpResponse.json({
          data: [
            {
              id: "cand-with-photo",
              email: "con.foto@ejemplo.org",
              first_name: "Elena",
              last_name: "Vargas",
              status: "active",
              email_verified_at: "2026-12-01T10:00:00Z",
              last_login_at: null,
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-05T10:00:00Z",
              roles: ["PATIENT"],
              has_profile_photo: true,
            },
            {
              id: "cand-no-photo",
              email: "sin.foto@ejemplo.org",
              first_name: "Mateo",
              last_name: "Silva",
              status: "active",
              email_verified_at: "2026-12-01T10:00:00Z",
              last_login_at: null,
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-05T10:00:00Z",
              roles: ["PATIENT"],
              has_profile_photo: false,
            },
          ],
          total: 2,
          page: 1,
          size: 10,
        })
      ),
      http.get("*/users/:userId/profile-photo", ({ params }) => {
        requestedUserIds.push(String(params.userId));
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/users/${params.userId}.webp`,
            expires_at: new Date(Date.now() + 90_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-05T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    render(
      <QueryClientProvider client={createQueryClient()}>
        <PatientUserLinkDialog
          open={true}
          onOpenChange={() => {}}
          patientId="pat-1"
          patientCode="PAT-000001"
          patientName="Elena Vargas"
          canReadUsers={true}
        />
      </QueryClientProvider>
    );

    const img = await screen.findByRole("img", {
      name: /Fotografía de perfil de Elena Vargas/i,
    });
    expect(img).toHaveAttribute(
      "src",
      "https://r2-private.example.com/users/cand-with-photo.webp"
    );
    expect(screen.getByText("MS")).toBeInTheDocument();
    expect(requestedUserIds).toEqual(["cand-with-photo"]);
  });
});

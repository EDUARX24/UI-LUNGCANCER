import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import { ProfilePhotoManager } from "@/features/profile/components/ProfilePhotoManager";
import { PROFILE_PHOTO_MAX_SIZE_BYTES } from "@/features/profile/utils/profilePhoto.utils";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

function renderManager(props?: Partial<React.ComponentProps<typeof ProfilePhotoManager>>) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <ProfilePhotoManager
        userId="usr-ui-11-2"
        firstName="Ana"
        lastName="Valero"
        email="ana.valero@hospital.org"
        {...props}
      />
    </QueryClientProvider>
  );
}

describe("ProfilePhotoManager Component (UI-11.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
  });

  it("renders default initials avatar on 404 and allows uploading a valid image", async () => {
    let hasPhoto = false;
    let putCalls = 0;

    server.use(
      http.get("*/users/me/profile-photo", () => {
        if (!hasPhoto) {
          return HttpResponse.json({ message: "Sin foto." }, { status: 404 });
        }
        return HttpResponse.json({
          data: {
            url: "https://r2-private.example.com/ana-uploaded.webp?sig=new",
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:20:00Z",
          },
          message: "OK",
        });
      }),
      http.put("*/users/me/profile-photo", () => {
        putCalls += 1;
        hasPhoto = true;
        return HttpResponse.json(
          {
            data: {
              content_type: "image/webp",
              size_bytes: 128,
              updated_at: "2026-12-04T12:20:00Z",
            },
            message: "Creada.",
          },
          { status: 201 }
        );
      })
    );

    renderManager();

    await waitFor(() => {
      expect(screen.getByText("AV")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Subir fotografía/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Eliminar fotografía/i })).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Seleccionar archivo de fotografía de perfil/i);
    const validFile = new File([new Uint8Array(128)], "portrait.jpg", { type: "image/jpeg" });

    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(putCalls).toBe(1);
      const img = screen.getByRole("img", { name: /Fotografía de perfil de Ana Valero/i });
      expect(img).toHaveAttribute(
        "src",
        "https://r2-private.example.com/ana-uploaded.webp?sig=new"
      );
    });

    expect(toast.success).toHaveBeenCalledWith("Fotografía de perfil actualizada correctamente.");
    expect(screen.getByRole("button", { name: /Cambiar fotografía/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Eliminar fotografía/i })).toBeInTheDocument();
  });

  it("rejects invalid formats and files over 5 MiB locally before calling PUT", async () => {
    let putCalls = 0;

    server.use(
      http.get("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Sin foto." }, { status: 404 })
      ),
      http.put("*/users/me/profile-photo", () => {
        putCalls += 1;
        return HttpResponse.json({}, { status: 200 });
      })
    );

    renderManager();

    await waitFor(() => {
      expect(screen.getByText("AV")).toBeInTheDocument();
    });

    const fileInput = screen.getByLabelText(/Seleccionar archivo de fotografía de perfil/i);

    const invalidFile = new File([new Uint8Array(64)], "documento.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    await waitFor(() => {
      expect(
        screen.getByText(/Formato no compatible\. Usa una imagen JPEG, PNG o WebP\./i)
      ).toBeInTheDocument();
    });

    const oversizedFile = new File(
      [new Uint8Array(PROFILE_PHOTO_MAX_SIZE_BYTES + 1)],
      "huge.png",
      { type: "image/png" }
    );
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    await waitFor(() => {
      expect(
        screen.getByText(/La fotografía supera el límite permitido de 5 MiB\./i)
      ).toBeInTheDocument();
    });

    expect(putCalls).toBe(0);
  });

  it("displays understandable server errors for 409, 413, 422, and 503", async () => {
    server.use(
      http.get("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Sin foto." }, { status: 404 })
      )
    );

    renderManager();
    await waitFor(() => expect(screen.getByText("AV")).toBeInTheDocument());

    const fileInput = screen.getByLabelText(/Seleccionar archivo de fotografía de perfil/i);
    const validFile = new File([new Uint8Array(64)], "avatar.webp", { type: "image/webp" });

    server.use(
      http.put("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Conflict" }, { status: 409 })
      )
    );
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(
        screen.getByText(/La fotografía fue modificada de forma concurrente/i)
      ).toBeInTheDocument();
    });

    server.use(
      http.put("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Too large" }, { status: 413 })
      )
    );
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(screen.getByText(/supera el límite máximo de 5 MiB/i)).toBeInTheDocument();
    });

    server.use(
      http.put("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Invalid" }, { status: 422 })
      )
    );
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(screen.getByText(/no es una imagen JPEG, PNG o WebP válida/i)).toBeInTheDocument();
    });

    server.use(
      http.put("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Unavailable" }, { status: 503 })
      )
    );
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(
        screen.getByText(/El almacenamiento de fotografías no está disponible temporalmente/i)
      ).toBeInTheDocument();
    });
  });

  it("requires AlertDialog confirmation before deleting photo and resets to initials", async () => {
    let hasPhoto = true;
    let deleteCalls = 0;

    server.use(
      http.get("*/users/me/profile-photo", () => {
        if (!hasPhoto) {
          return HttpResponse.json({ message: "Sin foto." }, { status: 404 });
        }
        return HttpResponse.json({
          data: {
            url: "https://r2-private.example.com/ana-current.webp?sig=1",
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      }),
      http.delete("*/users/me/profile-photo", () => {
        deleteCalls += 1;
        hasPhoto = false;
        return new HttpResponse(null, { status: 204 });
      })
    );

    renderManager();

    await waitFor(() => {
      expect(
        screen.getByRole("img", { name: /Fotografía de perfil de Ana Valero/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Eliminar fotografía/i }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Cancelar/i }));
    expect(deleteCalls).toBe(0);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Eliminar fotografía/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: /Confirmar eliminación/i }));

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
      expect(screen.getByText("AV")).toBeInTheDocument();
    });

    expect(toast.success).toHaveBeenCalledWith(
      "Fotografía eliminada. Se restableció el avatar predeterminado."
    );
  });

  it("falls back to initials without infinite loop on repeated image load errors", async () => {
    let getCalls = 0;
    server.use(
      http.get("*/users/me/profile-photo", () => {
        getCalls += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/broken.webp?attempt=${getCalls}`,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    renderManager();

    const firstImg = await screen.findByRole("img", {
      name: /Fotografía de perfil de Ana Valero/i,
    });
    expect(firstImg).toHaveAttribute("src", "https://r2-private.example.com/broken.webp?attempt=1");

    // First image error triggers 1 recovery refetch
    fireEvent.error(firstImg);

    await waitFor(() => {
      expect(getCalls).toBe(2);
      expect(
        screen.getByRole("img", { name: /Fotografía de perfil de Ana Valero/i })
      ).toHaveAttribute("src", "https://r2-private.example.com/broken.webp?attempt=2");
    });

    // Second image error stops looping and shows initials + manual retry
    fireEvent.error(screen.getByRole("img", { name: /Fotografía de perfil de Ana Valero/i }));

    await waitFor(() => {
      expect(screen.getByText("AV")).toBeInTheDocument();
      expect(
        screen.getByText(/No se pudo cargar tu fotografía de perfil en este momento/i)
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
    });

    expect(getCalls).toBe(2);
  });
});

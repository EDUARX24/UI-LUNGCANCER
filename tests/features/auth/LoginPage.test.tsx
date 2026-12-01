import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthLayout } from "@/app/layouts/AuthLayout";
import { LoginPage } from "@/features/auth/pages/LoginPage";

describe("LoginPage & AuthLayout (UI-10.2A)", () => {
  it("renders login form fields without fake PACS indicators or ineffective remember checkbox", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: /Iniciar Sesión/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo electrónico/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Contraseña$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Iniciar Sesión/i })).toBeInTheDocument();
    expect(screen.getByText(/Portal Clínico LungSeg · Acceso por rol/i)).toBeInTheDocument();
    expect(screen.getByText(/Conexión Segura/i)).toBeInTheDocument();

    // Must NOT render ineffective remember checkbox or simulated PACS/DICOM indicators
    expect(screen.queryByLabelText(/Mantener sesión iniciada/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/PACS/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/DICOM/i)).not.toBeInTheDocument();
  });

  it("renders simplified AuthLayout footer without technical JWT + CSRF jargon", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText(/Acceso Clínico Protegido · Sesión Segura/i)).toBeInTheDocument();
    expect(screen.queryByText(/JWT \+ CSRF/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText(/API: HEALTHY/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it("toggles password visibility when clicking eye button", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const passwordInput = screen.getByPlaceholderText("••••••••••••");
    expect(passwordInput).toHaveAttribute("type", "password");

    const toggleBtn = screen.getByRole("button", { name: /Ver contraseña/i });
    fireEvent.click(toggleBtn);

    expect(passwordInput).toHaveAttribute("type", "text");
  });

  it("displays validation error if email is invalid", async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Correo electrónico/i);
    const submitBtn = screen.getByRole("button", { name: /Iniciar Sesión/i });

    fireEvent.change(emailInput, { target: { value: "invalid-email" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Ingresa un correo electrónico institucional válido/i)
      ).toBeInTheDocument();
    });
  });

  it("calls onSubmitMock on valid form submission without remember field", async () => {
    const mockSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <LoginPage onSubmitMock={mockSubmit} />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Correo electrónico/i);
    const passwordInput = screen.getByPlaceholderText("••••••••••••");
    const submitBtn = screen.getByRole("button", { name: /Iniciar Sesión/i });

    fireEvent.change(emailInput, { target: { value: "doctor@hospital.org" } });
    fireEvent.change(passwordInput, { target: { value: "Password123!" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockSubmit).toHaveBeenCalledWith({
        email: "doctor@hospital.org",
        password: "Password123!",
      });
    });
  });
});

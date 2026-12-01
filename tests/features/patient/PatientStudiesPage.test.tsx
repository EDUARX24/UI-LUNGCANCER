import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PatientStudiesPage } from "@/features/patient/pages/PatientStudiesPage";

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "u-2",
      email: "alejandra@paciente.es",
      first_name: "Alejandra",
      last_name: "Larios",
      roles: ["PATIENT"],
    },
    logout: vi.fn(),
    isAuthenticated: true,
    isLoading: false,
  }),
}));

describe("PatientStudiesPage Component", () => {
  it("indicates studies are not yet available, removes simulated downloads, and links to /my-record", () => {
    render(
      <MemoryRouter>
        <PatientStudiesPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /Mis Estudios TC e Informes Clínicos/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Alejandra Larios/i)).toBeInTheDocument();
    expect(screen.getByText(/MÓDULO EN PREPARACIÓN/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Los estudios e informes clínicos todavía no están disponibles/i)
    ).toBeInTheDocument();

    // Must not show fake studies or fake PDF downloads
    expect(screen.queryByText("TC-2024-8898")).not.toBeInTheDocument();
    expect(screen.queryByText("TC-2024-7102")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Descargar Informe/i })).not.toBeInTheDocument();

    const recordLink = screen.getByRole("link", { name: /Consultar mi expediente/i });
    expect(recordLink).toHaveAttribute("href", "/my-record");
  });
});

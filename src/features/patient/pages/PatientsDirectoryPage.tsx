import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Eye,
  FilterX,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";
import { EntityProfileAvatar } from "@/features/profile/components/EntityProfileAvatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { PatientStatusBadge } from "../components/PatientStatusBadge";
import { usePatientsListQuery } from "../hooks/usePatients";
import type { PatientStatus } from "../types";

export function PatientsDirectoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));

  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PatientStatus | "">("");

  // Debounce search input to avoid flooding GET /api/v1/patients on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      const normalized = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== normalized) {
          setPage(1);
        }
        return normalized;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const patientsQuery = usePatientsListQuery(
    {
      page,
      size,
      status: statusFilter,
      search: debouncedSearch,
    },
    { enabled: isAdmin }
  );

  if (!isAdmin) {
    return (
      <div className="flex flex-col w-full gap-5">
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <ShieldAlert className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol administrativo (ADMIN) con permiso{" "}
              <code className="font-mono">patients:read</code> para consultar el directorio de
              pacientes.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/forbidden")}
              className="border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] self-start sm:self-auto"
            >
              Ver detalles de acceso
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const patients = patientsQuery.data?.data ?? [];
  const total = patientsQuery.data?.total ?? 0;
  const activeCount = patients.filter((p) => p.status === "active").length;
  const inactiveCount = patients.filter((p) => p.status === "inactive").length;
  const archivedCount = patients.filter((p) => p.status === "archived").length;

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("");
    setPage(1);
  };

  const handleNewPatientClick = () => {
    navigate("/admin/patients/new");
  };

  return (
    <div className="flex flex-col w-full gap-5">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1a1aa] font-mono">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span>SISTEMA</span>
          <span className="text-[#52525b]">/</span>
          <span>GESTIÓN CLÍNICA</span>
          <span className="text-[#52525b]">/</span>
          <span className="text-[#a78bfa] font-medium">DIRECTORIO DE PACIENTES</span>
        </div>
        <span className="text-[11px] text-[#71717a]">
          SOLO PROYECCIÓN PÚBLICA · RBAC ADMIN
        </span>
      </div>

      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-1">
        <div className="flex flex-col gap-2 max-w-3xl min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#fafafa]">
              Directorio de Pacientes
            </h1>
            <Badge variant="clinical" className="rounded px-2 py-0.5 text-[11px] font-mono">
              v2.4 RBAC
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#a1a1aa] leading-relaxed">
            Registro administrativo centralizado de pacientes en LungSeg. Consulta código de
            paciente, nombre completo, estado operativo y fecha de alta sin exposición de
            identificadores sensibles.
          </p>

          {/* Status Summary Badges */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#121215] border border-[#27272a] text-xs font-mono text-[#a1a1aa]">
              <span className="text-[#71717a]">Total:</span>
              <span className="font-semibold text-[#fafafa]">{total} pacientes</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#121215] border border-[#27272a] text-xs font-mono text-[#34d399]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" />
              <span>{activeCount} activos (vista)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#121215] border border-[#27272a] text-xs font-mono text-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span>{inactiveCount} inactivos (vista)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#121215] border border-[#27272a] text-xs font-mono text-[#a1a1aa]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#71717a]" />
              <span>{archivedCount} archivados (vista)</span>
            </div>
          </div>
        </div>

        {/* Future Navigation Action */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            onClick={handleNewPatientClick}
            className="h-9 rounded-lg bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] text-xs font-semibold gap-1.5 px-3.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>Nuevo paciente</span>
          </Button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-[#0c0c0f] border border-[#27272a] rounded-xl p-2.5 flex flex-col md:flex-row md:items-center gap-2.5 w-full shadow-sm">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#71717a] pointer-events-none" />
          <Input
            type="text"
            maxLength={254}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Buscar pacientes por código o nombre"
            placeholder="Buscar por código (PAT-...), nombre o apellidos..."
            className="h-9 bg-[#121215] text-xs text-[#fafafa] placeholder:text-[#52525b] rounded-lg pl-9 pr-3 border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as PatientStatus | "");
              setPage(1);
            }}
            className="flex-1 sm:flex-none h-9 bg-[#121215] hover:bg-[#18181b] text-xs text-[#fafafa] border border-[#27272a] rounded-lg px-3 focus-visible:outline-none focus-visible:border-[#a78bfa] focus-visible:ring-2 focus-visible:ring-[#a78bfa]/40 cursor-pointer"
          >
            <option value="">Estado: Todos</option>
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
            <option value="archived">Archivado</option>
          </select>

          <div className="flex items-center gap-1.5 sm:border-l sm:border-[#27272a] sm:pl-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleResetFilters}
              title="Restablecer filtros"
              aria-label="Restablecer filtros"
              className="h-9 w-9 rounded-lg bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa]"
            >
              <FilterX className="w-4 h-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => patientsQuery.refetch()}
              title="Actualizar datos"
              aria-label="Actualizar datos"
              className="h-9 w-9 rounded-lg bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa]"
            >
              <RefreshCw
                className={`w-4 h-4 ${patientsQuery.isFetching ? "animate-spin text-[#a78bfa]" : ""}`}
              />
            </Button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {patientsQuery.isError && (
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              {
                extractApiError(
                  patientsQuery.error,
                  "No se pudo cargar el directorio de pacientes."
                ).message
              }
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => patientsQuery.refetch()}
              className="h-7 px-2.5 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs self-start sm:self-auto"
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Patients Table Container (Cards on < md, Data Table on md+) */}
      <div className="w-full overflow-hidden rounded-xl border border-[#27272a] bg-[#0c0c0f] shadow-sm flex flex-col">
        {patientsQuery.isLoading ? (
          <div className="p-10 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[#a1a1aa]">
            <Loader2 className="w-6 h-6 animate-spin text-[#a78bfa]" />
            <span>Cargando directorio de pacientes...</span>
          </div>
        ) : patients.length === 0 ? (
          <div className="p-10 flex flex-col items-center justify-center gap-3 text-center">
            <Users className="w-8 h-8 text-[#52525b]" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#fafafa]">
                No se encontraron pacientes con los filtros aplicados
              </p>
              <p className="text-xs text-[#71717a]">
                Prueba limpiando la búsqueda o seleccionando otro estado administrativo.
              </p>
            </div>
            {(debouncedSearch || statusFilter) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="bg-[#18181b] hover:bg-[#27272a] border-[#27272a] text-xs text-[#fafafa]"
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        ) : (
          <div className="md:overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs block md:table">
              <thead className="hidden md:table-header-group">
                <tr className="bg-[#121215]/80 text-[11px] uppercase tracking-wider text-[#a1a1aa] font-medium border-b border-[#27272a]">
                  <th className="px-4 py-3 font-medium">Código</th>
                  <th className="px-4 py-3 font-medium">Nombre completo</th>
                  <th className="px-4 py-3 font-medium">Estado administrativo</th>
                  <th className="px-4 py-3 font-medium">Fecha de registro</th>
                  <th className="px-4 py-3 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="block md:table-row-group divide-y divide-[#18181b]">
                {patients.map((patient) => {
                  const fullName = `${patient.first_name} ${patient.last_name}`.trim();

                  return (
                    <tr
                      key={patient.id}
                      className="block md:table-row p-4 md:p-0 space-y-3 md:space-y-0 hover:bg-[#121215]/80 transition-colors"
                    >
                      {/* Patient Code */}
                      <td className="flex items-center justify-between gap-2 md:table-cell md:px-4 md:py-3.5">
                        <span className="md:hidden text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                          Código
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#18181b] border border-[#27272a] font-mono text-[11px] font-medium text-[#a78bfa]">
                          {patient.patient_code}
                        </span>
                      </td>

                      {/* Full Name */}
                      <td className="block md:table-cell md:px-4 md:py-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <EntityProfileAvatar
                            kind="patient"
                            entityId={patient.id}
                            hasProfilePhoto={patient.has_profile_photo}
                            firstName={patient.first_name}
                            lastName={patient.last_name}
                            size="sm"
                            fallbackClassName="bg-[#18181b] text-[#fafafa] border-[#27272a]"
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="font-semibold text-[#fafafa] text-xs truncate">
                              {fullName}
                            </span>
                            <span className="text-[10px] font-mono text-[#71717a] truncate">
                              {patient.user_id
                                ? "Cuenta portal vinculada"
                                : "Sin cuenta portal vinculada"}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Administrative Status */}
                      <td className="flex items-center justify-between gap-2 md:table-cell md:px-4 md:py-3.5">
                        <span className="md:hidden text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                          Estado
                        </span>
                        <PatientStatusBadge status={patient.status} />
                      </td>

                      {/* Registration Date */}
                      <td className="flex items-center justify-between gap-2 md:table-cell md:px-4 md:py-3.5">
                        <span className="md:hidden text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                          Fecha de registro
                        </span>
                        <span className="text-[#fafafa] font-mono text-[11px]">
                          {formatDateTime(patient.created_at, "-")}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="flex items-center justify-between gap-2 pt-2 border-t border-[#18181b] md:border-t-0 md:pt-3.5 md:table-cell md:px-4 md:py-3.5 md:text-right">
                        <span className="md:hidden text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                          Acciones
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/admin/patients/${patient.id}`)}
                          aria-label={`Ver detalle de ${fullName}`}
                          className="h-7 px-2.5 rounded-md bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs font-medium text-[#fafafa] gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#a78bfa]" />
                          <span>Ver detalle</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          size={size}
          total={total}
          itemLabel="pacientes"
          onPageChange={setPage}
          onSizeChange={(newSize) => {
            setSize(newSize);
            setPage(1);
          }}
        />
      </div>

      {/* Compliance Footer Micro-Notice */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#0c0c0f] border border-[#27272a] text-xs text-[#a1a1aa] font-mono">
        <div className="flex items-center gap-2 min-w-0">
          <Lock className="w-4 h-4 text-[#34d399] shrink-0" />
          <span>
            Privacidad clínica: este listado utiliza únicamente PatientPublicResponse sin exponer
            documentos de identificación ni códigos internos.
          </span>
        </div>
        <Link
          to="/admin/audit"
          className="inline-flex items-center gap-1.5 text-[#a78bfa] hover:text-[#c4b5fd] hover:underline shrink-0"
        >
          <History className="w-3.5 h-3.5" />
          <span>Ver auditoría</span>
        </Link>
      </div>
    </div>
  );
}

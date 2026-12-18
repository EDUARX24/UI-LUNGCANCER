import { useState } from "react";
import { Cpu, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/context/AuthContext";
import { formatDateTime } from "@/lib/formatters";
import { useAIDefaultModelQuery } from "../hooks/useAIModels";
import { canAccessAIModelRegistry, hasAIModelPermission } from "../utils/aiModels.utils";
import { RegistryError, RegistryFields, RegistryLoading } from "./AIRegistryUI";
import { DefaultModelSelection } from "./DefaultModelSelection";

export function DefaultModelCard({ readOnly = false }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const allowed = hasAIModelPermission(user, "ai_models:read_default");
  const canEdit = !readOnly && allowed && canAccessAIModelRegistry(user);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const query = useAIDefaultModelQuery();
  const model = query.data;
  return (
    <Card className="border-[#a78bfa]/25">
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="rounded-lg border border-[#a78bfa]/25 bg-[#a78bfa]/10 p-2 text-[#c4b5fd]">
              <Cpu aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">Modelo predeterminado</h2>
              <p className="text-xs text-[#a1a1aa]">Segmentación de nódulos pulmonares</p>
            </div>
          </div>
          {allowed && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Actualizar modelo predeterminado"
              disabled={query.isFetching}
              onClick={() => query.refetch()}
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
            </Button>
          )}
        </div>
        {!allowed ? (
          <p className="text-sm text-[#a1a1aa]">
            No tienes permiso para consultar el modelo predeterminado.
          </p>
        ) : query.isError ? (
          <RegistryError
            error={query.error}
            retry={() => query.refetch()}
            label="Reintentar predeterminado"
          />
        ) : query.isPending ? (
          <RegistryLoading label="Consultando modelo predeterminado..." />
        ) : model ? (
          <div className="space-y-4 border-t border-[#27272a] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold break-words">{model.model_name}</p>
                <p className="text-xs text-[#a1a1aa] break-words font-mono">
                  {model.model_code} · v{model.version}
                </p>
              </div>
              {canEdit && (
                <Button asChild variant="outline" size="sm">
                  <Link to={`/admin/ai-models/${model.model_id}/versions/${model.model_version_id}`}>
                    Ver versión predeterminada
                  </Link>
                </Button>
              )}
            </div>
            <RegistryFields
              fields={[
                ["Versión seleccionada", model.display_label],
                ["Umbral", model.default_threshold],
                ["Revisión", model.revision],
                ["Arquitectura", model.architecture_key],
                ["Actualizado", formatDateTime(model.updated_at)],
              ]}
            />
          </div>
        ) : (
          <p className="border-t border-[#27272a] pt-4 text-sm text-[#a1a1aa]">
            No hay modelo predeterminado configurado.
          </p>
        )}
        {canEdit && (selectionOpen ? (
          <DefaultModelSelection key={user?.id} currentQuery={query} onClose={() => setSelectionOpen(false)} />
        ) : (
          <Button variant="outline" size="sm" disabled={!query.isSuccess || query.isFetching} onClick={() => {
            setSelectionOpen(true);
            void query.refetch();
          }}>
            {model ? "Cambiar modelo predeterminado" : "Configurar modelo predeterminado"}
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}

import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import { useAuth } from "@/features/auth/context/AuthContext";
import { canAccessAIModelRegistry, hasAIModelPermission } from "../utils/aiModels.utils";

function RegistryPermission({ children, allowDefaultRead }: { children: ReactNode; allowDefaultRead: boolean }) {
  const { user } = useAuth();
  return canAccessAIModelRegistry(user) || (allowDefaultRead && hasAIModelPermission(user, "ai_models:read_default")) ? (
    <>{children}</>
  ) : (
    <Navigate to="/forbidden" replace />
  );
}

export function AIModelsAccess({ children, allowDefaultRead = false }: { children: ReactNode; allowDefaultRead?: boolean }) {
  return (
    <ProtectedRoute requiredRoles={["ADMIN"]}>
      <RegistryPermission allowDefaultRead={allowDefaultRead}>
        {children}
      </RegistryPermission>
    </ProtectedRoute>
  );
}

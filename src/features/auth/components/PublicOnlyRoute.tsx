import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { resolveSafeHomeDestination } from "../utils/roleNavigation";

interface PublicOnlyRouteProps {
  children: ReactNode;
}

export function PublicOnlyRoute({ children }: PublicOnlyRouteProps) {
  const { user, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#a78bfa]" />
        <span className="text-xs font-mono text-[#a1a1aa]">
          Comprobando estado de sesión...
        </span>
      </div>
    );
  }

  if (isAuthenticated) {
    const destination = resolveSafeHomeDestination(user, true);
    return <Navigate to={destination.to} replace />;
  }

  return <>{children}</>;
}

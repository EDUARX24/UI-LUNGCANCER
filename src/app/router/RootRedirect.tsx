import { Navigate } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";
import { resolveSafeHomeDestination } from "@/features/auth/utils/roleNavigation";

export function RootRedirect() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  const destination = resolveSafeHomeDestination(user, isAuthenticated);
  return <Navigate to={destination.to} replace />;
}

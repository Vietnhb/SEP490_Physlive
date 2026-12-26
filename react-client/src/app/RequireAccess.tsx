import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useSessionStore } from "../shared/auth/sessionStore";
import { hasRole } from "../shared/auth/roles";
import RouteLoading from "./RouteLoading";

export default function RequireAccess({ ready, roles, children }: Readonly<{
  ready: boolean; roles?: readonly string[]; children: ReactNode;
}>) {
  const user = useSessionStore(state => state.user);
  if (!ready) return <RouteLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !hasRole(user.role, roles)) return <Navigate to="/" replace />;
  return children;
}
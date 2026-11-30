import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useSessionStore } from "../shared/auth/sessionStore";
import { hasRole } from "../shared/auth/roles";

export default function RequireAccess({ ready, roles, children }: Readonly<{
  ready: boolean; roles?: readonly string[]; children: ReactNode;
}>) {
  const user = useSessionStore(state => state.user);
  if (!ready) return <main className="route-loading" aria-busy="true" />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !hasRole(user.role, roles)) return <Navigate to="/" replace />;
  return children;
}
import { useCallback, useEffect, useState } from "react";
import {
  clearStoredSession,
  getStoredToken,
  isTokenExpired,
  parseJwtPayload,
  wbcApi,
} from "../services/wbcApi";

export function useSuperAdminAuth() {
  const [authState, setAuthState] = useState({
    loading: true,
    authenticated: false,
    authorized: false,
    user: null,
    error: "",
  });

  const verifySession = useCallback(async () => {
    const token = getStoredToken();
    if (!token || isTokenExpired(token)) {
      clearStoredSession();
      setAuthState({
        loading: false,
        authenticated: false,
        authorized: false,
        user: null,
        error: token ? "Your session has expired. Please sign in again." : "",
      });
      return;
    }

    const claims = parseJwtPayload(token);
    if (!claims) {
      clearStoredSession();
      setAuthState({
        loading: false,
        authenticated: false,
        authorized: false,
        user: null,
        error: "Invalid authentication token.",
      });
      return;
    }

    try {
      // Server-enforced Super Admin verification: RolesController is restricted to [Authorize(Roles = "Super Admin")]
      await wbcApi.roles.getAll();

      let serverProfile = null;
      if (claims.userId) {
        try {
          serverProfile = await wbcApi.users.getById(claims.userId);
        } catch {
          // Fallback to verified JWT claims if profile lookup returns differently
        }
      }

      if (serverProfile && serverProfile.isActive === false) {
        clearStoredSession();
        setAuthState({
          loading: false,
          authenticated: false,
          authorized: false,
          user: null,
          error: "This account has been deactivated.",
        });
        return;
      }

      setAuthState({
        loading: false,
        authenticated: true,
        authorized: true,
        user: {
          userId: serverProfile?.userID ?? serverProfile?.userId ?? claims.userId,
          fullName:
            serverProfile?.fullName ||
            [serverProfile?.firstName, serverProfile?.lastName].filter(Boolean).join(" ") ||
            claims.name ||
            "Super Admin",
          email: serverProfile?.email || claims.email,
          role: serverProfile?.roleName || serverProfile?.role?.roleName || claims.role || "Super Admin",
          isActive: serverProfile?.isActive ?? true,
        },
        error: "",
      });
    } catch (err) {
      const isForbidden = err.status === 403;
      const isUnauth = err.status === 401;
      if (isUnauth) {
        clearStoredSession();
      }
      setAuthState({
        loading: false,
        authenticated: !isUnauth,
        authorized: false,
        user: isUnauth ? null : { email: claims.email, role: claims.role },
        error: isForbidden
          ? "Access denied. Only users with the Super Admin role can access this console."
          : err.message || "Unable to verify Super Admin authorization.",
      });
    }
  }, []);

  useEffect(() => {
    verifySession();

    const onUnauthorized = () => {
      setAuthState({
        loading: false,
        authenticated: false,
        authorized: false,
        user: null,
        error: "Your session expired or was revoked. Please sign in again.",
      });
    };

    window.addEventListener("wbc:unauthorized", onUnauthorized);
    const interval = setInterval(() => {
      const token = getStoredToken();
      if (token && isTokenExpired(token)) {
        clearStoredSession();
        onUnauthorized();
      }
    }, 30000);

    return () => {
      window.removeEventListener("wbc:unauthorized", onUnauthorized);
      clearInterval(interval);
    };
  }, [verifySession]);

  const logout = useCallback(() => {
    clearStoredSession();
    setAuthState({
      loading: false,
      authenticated: false,
      authorized: false,
      user: null,
      error: "",
    });
    window.location.hash = "";
    // Reset App.jsx's in-memory session too, otherwise #/superadmin stays reachable until refresh.
    window.location.reload();
  }, []);

  return {
    ...authState,
    refreshAuth: verifySession,
    logout,
  };
}
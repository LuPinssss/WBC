import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw, ShieldCheck, Mail, User } from "lucide-react";
import { apiRequest, getAuthSession } from "../../data/apiClient";
import { ProfileSkeleton } from "../../components/Skeleton";

function readTokenExpiry(token) {
  if (!token || typeof token !== "string") return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(base64);
    const payload = JSON.parse(json);
    if (!payload?.exp) return null;
    const expMs = Number(payload.exp) * 1000;
    if (!Number.isFinite(expMs)) return null;
    return new Date(expMs);
  } catch {
    return null;
  }
}

function buildSessionFallback() {
  const session = getAuthSession();
  const firstName = session?.firstName ?? session?.FirstName ?? "";
  const lastName = session?.lastName ?? session?.LastName ?? "";
  const fullName =
    session?.fullName ||
    session?.name ||
    [firstName, lastName].filter(Boolean).join(" ") ||
    session?.email ||
    session?.Email ||
    "Employee Account";

  return {
    userID: session?.userID ?? session?.UserID ?? null,
    firstName,
    lastName,
    fullName,
    email: session?.email ?? session?.Email ?? "",
    roleName: session?.roleName ?? session?.RoleName ?? session?.role ?? session?.Role ?? "",
    isActive: session?.isActive ?? session?.IsActive ?? true,
    createdAt: session?.createdAt ?? session?.CreatedAt ?? null,
    tokenExpiry: readTokenExpiry(session?.token),
  };
}

export default function EmployeeProfile() {
  const [profile, setProfile] = useState(() => buildSessionFallback());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");
    const session = getAuthSession();
    const tokenExpiry = readTokenExpiry(session?.token);

    try {
      const { data } = await apiRequest("/api/Auth/me");
      if (data && typeof data === "object") {
        const firstName = data.firstName ?? data.FirstName ?? "";
        const lastName = data.lastName ?? data.LastName ?? "";
        const fullName =
          [firstName, lastName].filter(Boolean).join(" ") ||
          data.email ||
          data.Email ||
          "Employee Account";

        setProfile({
          userID: data.userID ?? data.UserID ?? null,
          firstName,
          lastName,
          fullName,
          email: data.email ?? data.Email ?? "",
          roleName: data.roleName ?? data.RoleName ?? "",
          isActive: data.isActive ?? data.IsActive ?? true,
          createdAt: data.createdAt ?? data.CreatedAt ?? null,
          tokenExpiry,
        });
      }
    } catch (err) {
      setProfile(buildSessionFallback());
      setError(
        err?.message
          ? `Showing saved session info (${err.message}).`
          : "Showing saved session info."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const initials = String(profile.fullName || "E")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  const formattedCreatedAt = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  const formattedExpiry = profile.tokenExpiry
    ? profile.tokenExpiry.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  const isActive = profile.isActive !== false;

  return (
    <div className="e-page">
      <Link to="/employee/home" className="e-back-link">
        <ArrowLeft size={16} /> Back to Home
      </Link>

      <header className="e-head-row">
        <div>
          <h1>My Profile</h1>
          <p>
            View your authenticated staff account details and current portal session.
          </p>
        </div>

        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={loadProfile}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? "Refreshing..." : "Refresh Profile"}
          </button>
        </div>
      </header>

      {error && (
        <div className="e-alert-box" role="status">
          {error}
        </div>
      )}

      {loading && !profile.userID ? (
        <ProfileSkeleton />
      ) : (
        <div className="e-detail-grid">
        <section className="e-card">
          <h2>Account Identity</h2>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              marginBottom: "16px",
              paddingBottom: "14px",
              borderBottom: "1px solid rgba(26, 35, 126, 0.1)",
            }}
          >
            <span
              className="e-avatar"
              aria-hidden="true"
              style={{ width: "46px", height: "46px", fontSize: "15px" }}
            >
              {initials}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "16px", fontWeight: 600 }}>
                {profile.fullName}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  flexWrap: "wrap",
                  marginTop: "4px",
                }}
              >
                <span className="e-badge e-badge-info">
                  <ShieldCheck size={12} />
                  {profile.roleName || "Personnel"}
                </span>
                <span
                  className={`e-badge ${
                    isActive ? "e-badge-success" : "e-badge-danger"
                  }`}
                >
                  {isActive ? "Active" : "Inactive"}
                </span>
              </div>
            </div>
          </div>

          <dl className="e-dl">
            <div className="e-dl-row">
              <dt>First Name</dt>
              <dd>{profile.firstName || "—"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Last Name</dt>
              <dd>{profile.lastName || "—"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <Mail size={13} aria-hidden="true" />
                  Email
                </span>
              </dt>
              <dd>{profile.email || "—"}</dd>
            </div>
          </dl>
        </section>

        <section className="e-card">
          <h2>Role &amp; Session Details</h2>
          <dl className="e-dl">
            <div className="e-dl-row">
              <dt>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <User size={13} aria-hidden="true" />
                  User ID
                </span>
              </dt>
              <dd>{profile.userID != null ? `#${profile.userID}` : "—"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Assigned Role</dt>
              <dd>{profile.roleName || "—"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Account Status</dt>
              <dd>{isActive ? "Active" : "Inactive"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Member Since</dt>
              <dd>{formattedCreatedAt}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Session Expires</dt>
              <dd>{formattedExpiry}</dd>
            </div>
          </dl>
        </section>
      </div>
      )}
    </div>
  );
}

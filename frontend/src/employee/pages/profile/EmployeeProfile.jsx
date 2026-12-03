import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, KeyRound, RefreshCw, Save, ShieldCheck, Mail, User } from "lucide-react";
import { apiRequest, getAuthSession } from "../../data/apiClient";
import { setAuthSession } from "../../../api/client";
import { ProfileSkeleton } from "../../components/Skeleton";
import "../../styles/employee.css";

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

export default function EmployeeProfile({ embedded = false, onProfileUpdated } = {}) {
  const [profile, setProfile] = useState(() => buildSessionFallback());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editStatus, setEditStatus] = useState({ type: "", text: "" });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwStatus, setPwStatus] = useState({ type: "", text: "" });

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwStatus({ type: "", text: "" });

    if (!pwForm.currentPassword || !pwForm.newPassword || !pwForm.confirmPassword) {
      setPwStatus({ type: "error", text: "All password fields are required." });
      return;
    }

    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    const strong =
      pwForm.newPassword.length >= 8 &&
      pwForm.newPassword.length <= 128 &&
      /[A-Z]/.test(pwForm.newPassword) &&
      /[a-z]/.test(pwForm.newPassword) &&
      /[0-9]/.test(pwForm.newPassword) &&
      /[^A-Za-z0-9]/.test(pwForm.newPassword);

    if (!strong) {
      setPwStatus({
        type: "error",
        text: "New password must be 8-128 characters and include uppercase, lowercase, a number, and a special character.",
      });
      return;
    }

    if (pwForm.currentPassword === pwForm.newPassword) {
      setPwStatus({
        type: "error",
        text: "New password must be different from your current password.",
      });
      return;
    }

    setPwSaving(true);
    try {
      const { data } = await apiRequest("/api/Auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
          confirmPassword: pwForm.confirmPassword,
        }),
      });
      setPwStatus({
        type: "success",
        text: data?.message || "Password changed successfully.",
      });
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPwStatus({
        type: "error",
        text: err?.message || "Unable to change password.",
      });
    } finally {
      setPwSaving(false);
    }
  };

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
        setEditForm({
          firstName,
          lastName,
          email: data.email ?? data.Email ?? "",
        });
      }
    } catch (err) {
      const fb = buildSessionFallback();
      setProfile(fb);
      setEditForm({
        firstName: fb.firstName,
        lastName: fb.lastName,
        email: fb.email,
      });
      setError(
        err?.message
          ? `Showing saved session info (${err.message}).`
          : "Showing saved session info."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setEditStatus({ type: "", text: "" });

    const fn = editForm.firstName.trim();
    const ln = editForm.lastName.trim();
    const em = editForm.email.trim();

    if (fn.length < 2 || ln.length < 2) {
      setEditStatus({
        type: "error",
        text: "First name and last name must each contain at least 2 characters.",
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setEditStatus({ type: "error", text: "Please enter a valid email address." });
      return;
    }

    setEditSaving(true);
    try {
      const { data } = await apiRequest("/api/Auth/me", {
        method: "PUT",
        body: JSON.stringify({
          firstName: fn,
          lastName: ln,
          email: em,
        }),
      });

      const nextFirst = data?.firstName ?? data?.FirstName ?? fn;
      const nextLast = data?.lastName ?? data?.LastName ?? ln;
      const nextEmail = data?.email ?? data?.Email ?? em;
      const nextFull = `${nextFirst} ${nextLast}`.trim();

      setProfile((prev) => ({
        ...prev,
        firstName: nextFirst,
        lastName: nextLast,
        fullName: nextFull,
        email: nextEmail,
      }));
      setEditForm({ firstName: nextFirst, lastName: nextLast, email: nextEmail });

      const existingSession = getAuthSession();
      if (existingSession && existingSession.token) {
        const updatedSession = {
          ...existingSession,
          firstName: nextFirst,
          lastName: nextLast,
          fullName: nextFull,
          email: nextEmail,
        };
        setAuthSession(updatedSession);
        onProfileUpdated?.(updatedSession);
      }

      setEditStatus({ type: "success", text: "Personal information updated." });
    } catch (err) {
      setEditStatus({
        type: "error",
        text: err?.message || "Unable to update profile information.",
      });
    } finally {
      setEditSaving(false);
    }
  };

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

  const content = (
    <div className={embedded ? "sa-stack" : "e-page"}>
      {!embedded && (
        <Link to="/employee/home" className="e-back-link">
          <ArrowLeft size={16} /> Back to Home
        </Link>
      )}

      <header className="e-head-row">
        <div>
          <h1>My Profile</h1>
          <p>
            View and update your personal account details and security credentials.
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

          <form
            onSubmit={handleSaveProfile}
            style={{
              marginTop: "16px",
              paddingTop: "14px",
              borderTop: "1px solid rgba(26, 35, 126, 0.1)",
            }}
          >
            <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "10px" }}>
              Edit Personal Information
            </div>
            <div className="e-form-grid" style={{ marginBottom: "12px" }}>
              <div className="e-field">
                <label htmlFor="prof-first-name">
                  First Name <span className="e-req">*</span>
                </label>
                <input
                  id="prof-first-name"
                  type="text"
                  className="e-input"
                  required
                  value={editForm.firstName}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, firstName: e.target.value }))
                  }
                />
              </div>
              <div className="e-field">
                <label htmlFor="prof-last-name">
                  Last Name <span className="e-req">*</span>
                </label>
                <input
                  id="prof-last-name"
                  type="text"
                  className="e-input"
                  required
                  value={editForm.lastName}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, lastName: e.target.value }))
                  }
                />
              </div>
              <div className="e-field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="prof-email">
                  Email <span className="e-req">*</span>
                </label>
                <input
                  id="prof-email"
                  type="email"
                  className="e-input"
                  required
                  value={editForm.email}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                />
              </div>
            </div>

            {editStatus.text && (
              <div
                className={`e-alert-box ${editStatus.type === "error" ? "is-danger" : ""}`}
                role="status"
                style={{ marginBottom: "10px" }}
              >
                {editStatus.text}
              </div>
            )}

            <button type="submit" className="e-btn e-btn-primary" disabled={editSaving}>
              <Save size={15} />
              {editSaving ? "Saving..." : "Save Profile"}
            </button>
          </form>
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

        <section className="e-card" style={{ gridColumn: "1 / -1" }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <KeyRound size={17} aria-hidden="true" />
            Change Password
          </h2>
          <p className="e-soft" style={{ marginTop: 0, marginBottom: "14px" }}>
            Update your staff account password. Your current password is required for verification.
          </p>

          <form onSubmit={handleChangePassword} style={{ maxWidth: "460px" }}>
            <div className="e-field" style={{ marginBottom: "12px" }}>
              <label htmlFor="emp-current-password">
                Current Password <span className="e-req">*</span>
              </label>
              <input
                id="emp-current-password"
                type="password"
                className="e-input"
                autoComplete="current-password"
                required
                value={pwForm.currentPassword}
                onChange={(e) =>
                  setPwForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                }
                placeholder="Enter current password"
              />
            </div>

            <div className="e-field" style={{ marginBottom: "12px" }}>
              <label htmlFor="emp-new-password">
                New Password <span className="e-req">*</span>
              </label>
              <input
                id="emp-new-password"
                type="password"
                className="e-input"
                autoComplete="new-password"
                required
                value={pwForm.newPassword}
                onChange={(e) =>
                  setPwForm((prev) => ({ ...prev, newPassword: e.target.value }))
                }
                placeholder="Min 8 chars, upper, lower, number, special"
              />
            </div>

            <div className="e-field" style={{ marginBottom: "14px" }}>
              <label htmlFor="emp-confirm-password">
                Confirm New Password <span className="e-req">*</span>
              </label>
              <input
                id="emp-confirm-password"
                type="password"
                className="e-input"
                autoComplete="new-password"
                required
                value={pwForm.confirmPassword}
                onChange={(e) =>
                  setPwForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                }
                placeholder="Re-enter new password"
              />
            </div>

            {pwStatus.text && (
              <div
                className={`e-alert-box ${pwStatus.type === "error" ? "is-danger" : ""}`}
                role="status"
                style={{ marginBottom: "14px" }}
              >
                {pwStatus.text}
              </div>
            )}

            <button
              type="submit"
              className="e-btn e-btn-primary"
              disabled={pwSaving}
            >
              <KeyRound size={15} />
              {pwSaving ? "Updating Password..." : "Update Password"}
            </button>
          </form>
        </section>
      </div>
      )}
    </div>
  );

  return embedded ? (
    <div
      className="employee-app"
      style={{ display: "block", minHeight: 0, background: "transparent" }}
    >
      {content}
    </div>
  ) : (
    content
  );
}

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Database, KeyRound, Server, Shield, XCircle } from "lucide-react";
import { wbcApi } from "../../services/wbcApi";

export default function SystemMonitoring({ subView = "system-config", currentUser, refreshSignal }) {
  const [healthStatus, setHealthStatus] = useState({
    loading: true,
    healthy: false,
    message: "",
    checkedAt: null,
  });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [pwStatus, setPwStatus] = useState({ type: "", text: "" });
  const [pwSaving, setPwSaving] = useState(false);

  const checkHealth = useCallback(async () => {
    setHealthStatus((prev) => ({ ...prev, loading: true }));
    try {
      const res = await wbcApi.system.health();
      setHealthStatus({
        loading: false,
        healthy: true,
        message: typeof res === "string" ? res : res?.status || "Operational database connected (200 OK)",
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setHealthStatus({
        loading: false,
        healthy: false,
        message: err.message || "Health endpoint unreachable",
        checkedAt: new Date().toLocaleTimeString(),
      });
    }
  }, []);

  const [etlStatus, setEtlStatus] = useState({ loading: true, connected: false, etl: [], message: "" });

  const checkEtl = useCallback(async () => {
    setEtlStatus((prev) => ({ ...prev, loading: true }));
    try {
      const res = await wbcApi.warehouse.etlStatus();
      setEtlStatus({
        loading: false,
        connected: Boolean(res?.connected),
        source: res?.source,
        etl: res?.etl || [],
        message: res?.message || "",
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setEtlStatus({
        loading: false,
        connected: false,
        etl: [],
        message: err.message || "Warehouse status endpoint unreachable",
        checkedAt: new Date().toLocaleTimeString(),
      });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth, refreshSignal]);

  useEffect(() => {
    checkEtl();
  }, [checkEtl, refreshSignal]);

  const latestEtlLoad = etlStatus.etl
    .map((r) => (r.lastSuccessfulLoad ? new Date(r.lastSuccessfulLoad) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()))
    .sort((a, b) => b - a)[0];

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwStatus({ type: "", text: "" });

    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({ type: "error", text: "New password and confirmation do not match." });
      return;
    }

    const strong =
      pwForm.newPassword.length >= 8 &&
      /[A-Z]/.test(pwForm.newPassword) &&
      /[a-z]/.test(pwForm.newPassword) &&
      /[0-9]/.test(pwForm.newPassword) &&
      /[^A-Za-z0-9]/.test(pwForm.newPassword);

    if (!strong) {
      setPwStatus({
        type: "error",
        text: "Password must be at least 8 characters with uppercase, lowercase, number, and special character.",
      });
      return;
    }

    setPwSaving(true);
    try {
      await wbcApi.auth.changePassword({
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setPwStatus({ type: "success", text: "Password updated successfully." });
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPwStatus({
        type: "error",
        text:
          err.status === 404 || err.status === 405
            ? "Endpoint POST /api/Auth/change-password is not yet implemented on the backend."
            : err.message || "Unable to change password.",
      });
    } finally {
      setPwSaving(false);
    }
  };

  /* Account Views (Section J) */
  if (subView === "account-profile") {
    return (
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>My Super Admin Profile</h3>
            <p className="sa-card-sub">Verified identity claims from your active JWT session.</p>
          </div>
          <Shield size={20} className="sa-text-primary" />
        </div>
        <div className="sa-detail-grid">
          <div>
            <span>User ID</span>
            <strong>#{currentUser?.userId ?? "—"}</strong>
          </div>
          <div>
            <span>Full Name</span>
            <strong>{currentUser?.fullName || "Super Admin"}</strong>
          </div>
          <div>
            <span>Email Address</span>
            <strong>{currentUser?.email || "—"}</strong>
          </div>
          <div>
            <span>Authorized Role</span>
            <strong>{currentUser?.role || "Super Admin"}</strong>
          </div>
          <div>
            <span>Account Status</span>
            <strong>{currentUser?.isActive ? "Active" : "Inactive"}</strong>
          </div>
          <div>
            <span>JWT Token Lifetime</span>
            <strong>60 minutes (Server Configured)</strong>
          </div>
        </div>
      </div>
    );
  }

  if (subView === "account-password") {
    return (
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Change Password</h3>
            <p className="sa-card-sub">Update your credentials via ASP.NET Core PasswordHasher.</p>
          </div>
          <KeyRound size={20} className="sa-text-primary" />
        </div>

        <form onSubmit={handleChangePassword} className="sa-form sa-form-narrow">
          <label className="sa-field">
            <span>Current Password *</span>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            />
          </label>
          <label className="sa-field">
            <span>New Password *</span>
            <input
              type="password"
              required
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            />
          </label>
          <label className="sa-field">
            <span>Confirm New Password *</span>
            <input
              type="password"
              required
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
            />
          </label>

          {pwStatus.text && (
            <div className={pwStatus.type === "error" ? "sa-form-error" : "sa-banner sa-banner-success"}>
              {pwStatus.text}
            </div>
          )}

          <button type="submit" className="sa-btn sa-btn-primary" disabled={pwSaving}>
            {pwSaving ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>
    );
  }

  /* System Configuration & Database/ETL Monitoring (Section I) */
  return (
    <div className="sa-stack">
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Database & API Connectivity Monitoring</h3>
            <p className="sa-card-sub">
              All database status checks route through ASP.NET Core Web API (<code>/health</code>). React never connects directly to MariaDB.
            </p>
          </div>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={checkHealth}>
            Test Connection
          </button>
        </div>

        <div className="sa-mini-stats">
          <div>
            <span>ASP.NET Core Web API</span>
            <strong>{wbcApi.baseUrl || `${window.location.origin} (same origin)`}</strong>
          </div>
          <div>
            <span>Operational DB (wbc_db)</span>
            <strong className={healthStatus.healthy ? "sa-text-success" : "sa-text-danger"}>
              {healthStatus.loading ? (
                "Checking..."
              ) : healthStatus.healthy ? (
                <span className="sa-inline-badges">
                  <CheckCircle2 size={15} /> {healthStatus.message}
                </span>
              ) : (
                <span className="sa-inline-badges">
                  <XCircle size={15} /> {healthStatus.message}
                </span>
              )}
            </strong>
          </div>
          <div>
            <span>Last Checked</span>
            <strong>{healthStatus.checkedAt || "—"}</strong>
          </div>
          <div>
            <span>Storage Engine & Isolation</span>
            <strong>MariaDB InnoDB · REPEATABLE-READ</strong>
          </div>
        </div>
      </div>

      {/* Data Warehouse & ETL Status Card (live from /api/warehouse/etl-status) */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Data Warehouse & Python ETL Pipeline Status</h3>
            <p className="sa-card-sub">
              Tracks <code>db_warehouse</code> synchronization (<code>ETLControl</code> watermarks).
            </p>
          </div>
          <Database size={20} className="sa-text-primary" />
        </div>

        {!etlStatus.loading && !etlStatus.connected && (
          <div className="sa-banner sa-banner-warn" role="alert">
            <span>
              <strong>Warehouse unavailable:</strong> {etlStatus.message || "Could not reach the data warehouse."}
            </span>
          </div>
        )}

        <div className="sa-detail-grid">
          <div>
            <span>Warehouse Connection Status</span>
            <strong>
              {etlStatus.loading
                ? "Checking..."
                : etlStatus.connected
                ? `Connected (${etlStatus.source || "data warehouse"}) · checked ${etlStatus.checkedAt}`
                : "Not connected"}
            </strong>
          </div>
          <div>
            <span>Last Successful ETL Execution</span>
            <strong>{latestEtlLoad ? latestEtlLoad.toLocaleString() : "No loads recorded"}</strong>
          </div>
          {etlStatus.etl.map((r) => (
            <div key={r.sourceTable}>
              <span>Watermark: {r.sourceTable}</span>
              <strong>{r.lastSuccessfulLoad ? new Date(r.lastSuccessfulLoad).toLocaleString() : "Never loaded"}</strong>
            </div>
          ))}
          <div>
            <span>ETL Reconciliation Script</span>
            <strong>bi-dashboard/reconciliation.py</strong>
          </div>
        </div>
      </div>

      {/* System Configuration Reference */}
      {(
        <div className="sa-card">
          <div className="sa-card-header">
            <div>
              <h3>Security & Runtime Configuration Summary</h3>
              <p className="sa-card-sub">Active institutional security policies configured on the WBC backend.</p>
            </div>
            <Server size={20} className="sa-text-primary" />
          </div>
          <div className="sa-detail-grid">
            <div>
              <span>Authentication Scheme</span>
              <strong>JWT Bearer (60-minute expiration)</strong>
            </div>
            <div>
              <span>Login Rate Limiter</span>
              <strong>5 requests / minute per Client IP (HTTP 429)</strong>
            </div>
            <div>
              <span>Account Lockout Policy</span>
              <strong>5 consecutive failures → 15-minute lockout</strong>
            </div>
            <div>
              <span>Visitor ID Encryption</span>
              <strong>AES-256-GCM (12-byte nonce, 16-byte tag)</strong>
            </div>
            <div>
              <span>Password Hashing</span>
              <strong>{"ASP.NET Core PasswordHasher<TUser>"}</strong>
            </div>
            <div>
              <span>Secret Management</span>
              <strong>.NET User Secrets (excluded from Git)</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
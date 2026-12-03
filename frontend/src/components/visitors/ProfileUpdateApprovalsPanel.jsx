import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, GitCompare, RefreshCw, XCircle } from "lucide-react";
import { wbcApi } from "../../services/wbcApi";

function formatDateTime(val) {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString();
}

export default function ProfileUpdateApprovalsPanel({
  refreshSignal = 0,
  onDataChanged,
  variant = "admin", // "admin" (uses sa-* classes) | "employee" (uses e-* classes)
}) {
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState("Pending");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await wbcApi.visitors.getProfileUpdateRequests();
      setRequests(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err?.message || "Failed to load visitor profile update requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) return loadRequests();
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [loadRequests, refreshSignal]);

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((r) => String(r.status).toLowerCase() === "pending").length,
      approved: requests.filter((r) => String(r.status).toLowerCase() === "approved").length,
      rejected: requests.filter((r) => String(r.status).toLowerCase() === "rejected").length,
    }),
    [requests]
  );

  const filtered = useMemo(() => {
    if (statusFilter === "All") return requests;
    return requests.filter(
      (r) => String(r.status || "").toLowerCase() === statusFilter.toLowerCase()
    );
  }, [requests, statusFilter]);

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await wbcApi.visitors.decideProfileUpdateRequest(approveTarget.requestId, true, {});
      setNotice(
        `Approved profile update for ${approveTarget.visitorName} (Visitor #${approveTarget.visitorID}). Official profile updated.`
      );
      setApproveTarget(null);
      await loadRequests();
      onDataChanged?.();
    } catch (err) {
      setError(err?.message || "Failed to approve profile update request.");
      setApproveTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const cleanReason = rejectReason.trim();
    if (!cleanReason) {
      setRejectError("Please provide a rejection reason.");
      return;
    }

    setBusy(true);
    setRejectError("");
    setError("");
    setNotice("");
    try {
      await wbcApi.visitors.decideProfileUpdateRequest(rejectTarget.requestId, false, {
        reason: cleanReason,
        remarks: cleanReason,
      });
      setNotice(
        `Rejected profile update for ${rejectTarget.visitorName} (Visitor #${rejectTarget.visitorID}). Approved profile preserved.`
      );
      setRejectTarget(null);
      setRejectReason("");
      await loadRequests();
      onDataChanged?.();
    } catch (err) {
      setRejectError(err?.message || "Failed to reject profile update request.");
    } finally {
      setBusy(false);
    }
  };

  const isEmp = variant === "employee";
  const cardCls = isEmp ? "e-card" : "sa-card";
  const btnPrimary = isEmp ? "e-btn e-btn-primary" : "sa-btn sa-btn-primary";
  const btnSecondary = isEmp ? "e-btn e-btn-outline" : "sa-btn sa-btn-secondary";
  const btnDanger = isEmp ? "e-btn e-btn-danger" : "sa-btn sa-btn-danger-outline";
  const tableCls = isEmp ? "e-table" : "sa-table";
  const tableWrapCls = isEmp ? "e-table-wrap" : "sa-table-wrap";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      {notice && (
        <div
          className={isEmp ? "e-alert-box" : "sa-banner sa-banner-success"}
          role="status"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}
        >
          <span>{notice}</span>
          <button type="button" className={btnSecondary} onClick={() => setNotice("")}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className={isEmp ? "e-alert-box is-danger" : "sa-banner sa-banner-warn"} role="alert">
          {error}
        </div>
      )}

      <div className={cardCls}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
              <GitCompare size={18} aria-hidden="true" />
              Visitor Profile Update Approvals
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: "0.82rem", opacity: 0.78 }}>
              Compare existing approved details with proposed visitor updates before applying changes.
            </p>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {[
              { key: "Pending", label: `Pending (${counts.pending})` },
              { key: "Approved", label: `Approved (${counts.approved})` },
              { key: "Rejected", label: `Rejected (${counts.rejected})` },
              { key: "All", label: `All (${counts.all})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={statusFilter === tab.key ? btnPrimary : btnSecondary}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}

            <button
              type="button"
              className={btnSecondary}
              onClick={loadRequests}
              disabled={loading}
              aria-label="Refresh profile update requests"
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <p style={{ padding: "18px 0", opacity: 0.75 }}>Loading profile update requests...</p>
        ) : filtered.length === 0 ? (
          <div style={{ padding: "24px 12px", textAlign: "center", opacity: 0.78 }}>
            No {statusFilter.toLowerCase()} visitor profile update requests found.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {filtered.map((req) => {
              const isPending = String(req.status).toLowerCase() === "pending";
              const isApproved = String(req.status).toLowerCase() === "approved";
              const diffs = Array.isArray(req.changedFields) ? req.changedFields : [];

              return (
                <div
                  key={req.requestId}
                  style={{
                    border: "1px solid rgba(26, 35, 126, 0.16)",
                    borderRadius: "10px",
                    padding: "14px",
                    background: isPending ? "rgba(255, 248, 225, 0.45)" : "transparent",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginBottom: "10px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong>
                          {req.visitorName} (Visitor #{req.visitorID})
                        </strong>
                        <span
                          className={
                            isEmp
                              ? `e-badge ${isApproved ? "e-badge-success" : isPending ? "e-badge-warn" : "e-badge-danger"}`
                              : `sa-badge sa-badge-${String(req.status || "pending").toLowerCase()}`
                          }
                        >
                          {req.status}
                        </span>
                        <span style={{ fontSize: "0.75rem", opacity: 0.72 }}>
                          Request #{req.requestId}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.78rem", opacity: 0.78, marginTop: "3px" }}>
                        <Clock size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                        Submitted: {formatDateTime(req.submittedAt)}
                        {req.reviewedAt &&
                          ` · Reviewed ${formatDateTime(req.reviewedAt)} by ${req.reviewedByName || "Staff"}`}
                      </div>
                    </div>

                    {isPending && (
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className={btnPrimary}
                          disabled={busy}
                          onClick={() => setApproveTarget(req)}
                        >
                          <CheckCircle2 size={14} /> Approve Changes
                        </button>
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={busy}
                          onClick={() => {
                            setRejectTarget(req);
                            setRejectReason("");
                            setRejectError("");
                          }}
                        >
                          <XCircle size={14} /> Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {req.rejectionReason && (
                    <div
                      style={{
                        marginBottom: "10px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        background: "#fde8e8",
                        color: "#9b1c1c",
                        fontSize: "0.82rem",
                      }}
                    >
                      <strong>Rejection Reason:</strong> {req.rejectionReason}
                    </div>
                  )}

                  <div className={tableWrapCls}>
                    <table className={tableCls}>
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Existing Value</th>
                          <th>Proposed Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {diffs.length === 0 ? (
                          <tr>
                            <td colSpan={3} style={{ textAlign: "center", opacity: 0.7 }}>
                              No changed fields recorded.
                            </td>
                          </tr>
                        ) : (
                          diffs.map((d) => (
                            <tr key={d.field}>
                              <td>
                                <strong>{d.label}</strong>
                              </td>
                              <td>
                                <span
                                  style={{
                                    background: "#fdecec",
                                    color: "#8b1c1c",
                                    padding: "2px 7px",
                                    borderRadius: "6px",
                                    fontSize: "0.82rem",
                                  }}
                                >
                                  {d.oldValue || "—"}
                                </span>
                              </td>
                              <td>
                                <span
                                  style={{
                                    background: "#e3f5ea",
                                    color: "#12582e",
                                    padding: "2px 7px",
                                    borderRadius: "6px",
                                    fontSize: "0.82rem",
                                    fontWeight: 600,
                                  }}
                                >
                                  {d.newValue || "—"}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Approve Confirmation Modal */}
      {approveTarget && (
        <div
          className={isEmp ? "e-modal-backdrop" : "sa-modal-backdrop"}
          onClick={() => !busy && setApproveTarget(null)}
        >
          <div
            className={isEmp ? "e-modal" : "sa-modal sa-modal-sm"}
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={isEmp ? "e-modal-head" : "sa-modal-header"}>
              <h3>Approve Profile Update?</h3>
            </div>
            <div className={isEmp ? "" : "sa-modal-body"}>
              <p style={{ margin: "0 0 14px", fontSize: "0.86rem" }}>
                Apply proposed profile changes for <strong>{approveTarget.visitorName}</strong>{" "}
                (Visitor #{approveTarget.visitorID})? Their account approval and active status will remain unchanged.
              </p>
            </div>
            <div className={isEmp ? "e-head-actions" : "sa-modal-footer"}>
              <button
                type="button"
                className={btnSecondary}
                disabled={busy}
                onClick={() => setApproveTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={busy}
                onClick={handleConfirmApprove}
              >
                {busy ? "Approving..." : "Confirm Approval"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          className={isEmp ? "e-modal-backdrop" : "sa-modal-backdrop"}
          onClick={() => !busy && setRejectTarget(null)}
        >
          <div
            className={isEmp ? "e-modal" : "sa-modal"}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={isEmp ? "e-modal-head" : "sa-modal-header"}>
              <div>
                <h3 style={{ margin: 0 }}>Reject Profile Update</h3>
                <p style={{ margin: "4px 0 0", fontSize: "0.8rem", opacity: 0.78 }}>
                  {rejectTarget.visitorName} (Visitor #{rejectTarget.visitorID})
                </p>
              </div>
            </div>
            <form onSubmit={handleConfirmReject}>
              <div style={{ margin: "12px 0" }}>
                <label
                  htmlFor="profile-reject-reason"
                  style={{ display: "block", fontSize: "0.82rem", fontWeight: 600, marginBottom: "6px" }}
                >
                  Rejection Reason *
                </label>
                <textarea
                  id="profile-reject-reason"
                  rows={3}
                  required
                  className={isEmp ? "e-textarea" : ""}
                  style={
                    isEmp
                      ? undefined
                      : {
                          width: "100%",
                          padding: "8px 10px",
                          border: "1px solid #dce1f2",
                          borderRadius: "8px",
                          fontFamily: "inherit",
                        }
                  }
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectError) setRejectError("");
                  }}
                  placeholder="Explain why these profile changes were rejected..."
                />
                {rejectError && (
                  <div style={{ color: "#b71c1c", fontSize: "0.8rem", marginTop: "6px" }}>
                    {rejectError}
                  </div>
                )}
              </div>

              <div className={isEmp ? "e-head-actions" : "sa-modal-footer"}>
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy}
                  onClick={() => setRejectTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={btnDanger}
                  disabled={busy}
                >
                  {busy ? "Rejecting..." : "Confirm Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

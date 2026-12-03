import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, UserCheck, UserX, XCircle } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  FilterDropdown,
  Pagination,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";
import ProfileUpdateApprovalsPanel from "../../components/visitors/ProfileUpdateApprovalsPanel";

function formatDate(val) {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleDateString();
}

export default function VisitorManagement({
  subView = "visitors-records",
  globalSearch = "",
  refreshSignal,
  onDataChanged,
}) {
  const [visitors, setVisitors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [pendingUpdatesCount, setPendingUpdatesCount] = useState(0);
  const [activeTab, setActiveTab] = useState(
    subView === "visitors-approvals" ? "approvals" : "directory"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [verificationFilter, setVerificationFilter] = useState("All");
  const [accountStatusFilter, setAccountStatusFilter] = useState("All");
  const [regDateFilter, setRegDateFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedVisitor, setSelectedVisitor] = useState(null);

  useEffect(() => {
    if (subView === "visitors-approvals") {
      setActiveTab("approvals");
    } else if (subView === "visitors-records" || subView === "visitors-verification" || subView === "visitors-id") {
      setActiveTab("directory");
    }
  }, [subView]);

  // Ephemeral decrypted verification ID (cleared immediately when modal closes)
  const [verifyConfirmVisitor, setVerifyConfirmVisitor] = useState(null);
  const [decryptedIdValue, setDecryptedIdValue] = useState("");
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState("");

  // Visitor approval / rejection / account activation modals
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [accountActionTarget, setAccountActionTarget] = useState(null); // { type: 'activate'|'deactivate', visitor }
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [vRes, aRes, pRes] = await Promise.allSettled([
        wbcApi.visitors.getAll(),
        wbcApi.visitAppointments.getAll(),
        wbcApi.visitors.getProfileUpdateRequests("Pending"),
      ]);
      if (vRes.status === "rejected") throw vRes.reason;

      setVisitors(unwrapList(vRes.value));
      setAppointments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
      setPendingUpdatesCount(
        pRes.status === "fulfilled" && Array.isArray(pRes.value) ? pRes.value.length : 0
      );
    } catch (err) {
      setError(err.message || "Failed to load visitor records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const enrichedVisitors = useMemo(() => {
    return visitors.map((v) => {
      const id = v.visitorID ?? v.visitorId ?? v.id;
      const userId = v.userID ?? v.userId ?? null;
      const fullName =
        v.fullName ||
        [v.firstName, v.lastName].filter(Boolean).join(" ") ||
        v.user?.fullName ||
        `Visitor #${id}`;
      const email = v.email ?? v.Email ?? v.user?.email ?? "";
      const vAppointments = appointments.filter((a) => (a.visitorID ?? a.visitorId) === id);
      const verificationStatus = v.verificationStatus || v.VerificationStatus || "Pending";
      const verLower = String(verificationStatus).toLowerCase();
      const isVerified = verLower === "verified" || verLower === "approved";
      const isPending = verLower === "pending";
      const isRejected = verLower === "rejected";
      const isActive =
        v.isActive !== undefined && v.isActive !== null
          ? Boolean(v.isActive)
          : v.IsActive !== undefined && v.IsActive !== null
          ? Boolean(v.IsActive)
          : isVerified;
      const rejectionReason = v.rejectionReason ?? v.RejectionReason ?? "";
      const createdAt = v.createdAt ?? v.CreatedAt ?? "";

      return {
        ...v,
        _id: id,
        _userId: userId,
        _fullName: fullName,
        _email: email,
        _appointments: vAppointments,
        _isVerified: isVerified,
        _isPending: isPending,
        _isRejected: isRejected,
        _isActive: isActive,
        _verificationStatus: verificationStatus,
        _rejectionReason: rejectionReason,
        _createdAt: createdAt,
      };
    });
  }, [visitors, appointments]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  // Search strictly by visitor name/ID/email/relationship — NEVER by encrypted ID ciphertext
  const filteredVisitors = useMemo(() => {
    const list = enrichedVisitors.filter((v) => {
      if (verificationFilter === "Pending" && !v._isPending) return false;
      if (verificationFilter === "Verified" && !v._isVerified) return false;
      if (verificationFilter === "Rejected" && !v._isRejected) return false;

      if (accountStatusFilter === "Active" && !v._isActive) return false;
      if (accountStatusFilter === "Inactive" && v._isActive) return false;

      if (regDateFilter) {
        const createdIso = v._createdAt ? String(v._createdAt).slice(0, 10) : "";
        if (createdIso !== regDateFilter) return false;
      }

      if (effectiveSearch) {
        const hay = `${v._id} ${v._fullName} ${v._email} ${v.relationship || v.relationshipToPrisoner || ""} ${v.contactNumber || ""}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortOrder === "oldest") {
        const ta = a._createdAt ? new Date(a._createdAt).getTime() : 0;
        const tb = b._createdAt ? new Date(b._createdAt).getTime() : 0;
        return ta - tb || Number(a._id) - Number(b._id);
      }
      if (sortOrder === "name-asc") {
        return a._fullName.localeCompare(b._fullName);
      }
      if (sortOrder === "name-desc") {
        return b._fullName.localeCompare(a._fullName);
      }
      const ta = a._createdAt ? new Date(a._createdAt).getTime() : 0;
      const tb = b._createdAt ? new Date(b._createdAt).getTime() : 0;
      return tb - ta || Number(b._id) - Number(a._id);
    });
    return sorted;
  }, [
    enrichedVisitors,
    verificationFilter,
    accountStatusFilter,
    regDateFilter,
    sortOrder,
    effectiveSearch,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredVisitors.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedVisitors = useMemo(
    () => filteredVisitors.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredVisitors, safePage, pageSize]
  );

  const stats = useMemo(
    () => ({
      total: enrichedVisitors.length,
      pending: enrichedVisitors.filter((v) => v._isPending).length,
      approved: enrichedVisitors.filter((v) => v._isVerified).length,
      rejected: enrichedVisitors.filter((v) => v._isRejected).length,
      deactivated: enrichedVisitors.filter((v) => !v._isActive && !v._isPending).length,
    }),
    [enrichedVisitors]
  );

  const openVisitorProfile = (v) => {
    setDecryptedIdValue("");
    setDecryptError("");
    setSelectedVisitor(v);
  };

  const closeVisitorProfile = () => {
    setDecryptedIdValue("");
    setDecryptError("");
    setSelectedVisitor(null);
  };

  const handleAuthorizedDecrypt = async () => {
    if (!verifyConfirmVisitor) return;
    setDecrypting(true);
    setDecryptError("");
    try {
      const res = await wbcApi.visitors.getVerificationId(verifyConfirmVisitor._id);
      const plainId =
        typeof res === "string"
          ? res
          : res?.validIDNumber ?? res?.ValidIDNumber ?? res?.identificationNumber ?? res?.verificationId ?? res?.governmentId;
      if (!plainId) throw new Error("The server returned no ID number for this visitor.");
      setDecryptedIdValue(plainId);
      setSelectedVisitor(verifyConfirmVisitor);
      setVerifyConfirmVisitor(null);
    } catch (err) {
      setDecryptError(err.message || "Authorized ID decryption failed.");
      setSelectedVisitor(verifyConfirmVisitor);
      setVerifyConfirmVisitor(null);
    } finally {
      setDecrypting(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    setBusy(true);
    setError("");
    try {
      await wbcApi.visitors.updateVerification(approveTarget._id, { status: "Verified" });
      setNotice(`Approved and verified visitor ${approveTarget._fullName} (#${approveTarget._id}).`);
      setApproveTarget(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || "Failed to approve visitor account.");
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
      setRejectError("Please provide a rejection reason for the visitor.");
      return;
    }

    setBusy(true);
    setRejectError("");
    setError("");
    try {
      await wbcApi.visitors.updateVerification(rejectTarget._id, {
        status: "Rejected",
        reason: cleanReason,
      });
      setNotice(`Rejected visitor ${rejectTarget._fullName} (#${rejectTarget._id}).`);
      setRejectTarget(null);
      setRejectReason("");
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setRejectError(err.message || "Failed to reject visitor account.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAccountStatus = async () => {
    if (!accountActionTarget?.visitor?._userId) return;
    const { type, visitor } = accountActionTarget;
    setBusy(true);
    setError("");
    try {
      if (type === "deactivate") {
        await wbcApi.users.deactivate(visitor._userId);
        setNotice(`Deactivated visitor account for ${visitor._fullName}.`);
      } else {
        await wbcApi.users.activate(visitor._userId);
        setNotice(`Activated visitor account for ${visitor._fullName}.`);
      }
      setAccountActionTarget(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || "Failed to update visitor account status.");
      setAccountActionTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sa-stack">
      {notice && (
        <div className="sa-banner sa-banner-success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

      <div className="sa-banner sa-banner-info">
        <Lock size={16} />
        <span>
          <strong>AES-256-GCM Privacy Protection:</strong> Visitor government IDs are encrypted at rest and excluded from list responses. Accessing plaintext IDs invokes{" "}
          <code>{"GET /api/Visitors/{id}/verification-id"}</code> and records a{" "}
          <code>VIEW_VERIFICATION_ID</code> audit entry.
        </span>
      </div>

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              {activeTab === "approvals"
                ? "Visitor Profile Update Approvals"
                : subView === "visitors-verification"
                ? "Visitor Identity Verification"
                : subView === "visitors-id"
                ? "Encrypted Visitor ID Management"
                : "Visitor Directory & Account Approval"}
            </h3>
            <p className="sa-card-sub">
              Review visitor registrations, verify government IDs, approve or reject profile updates, and manage activation status.
            </p>
          </div>
          <div className="sa-row-actions">
            <button
              type="button"
              className={`sa-btn ${activeTab === "directory" ? "sa-btn-primary" : "sa-btn-secondary"}`}
              onClick={() => setActiveTab("directory")}
            >
              Visitor Directory ({stats.total})
            </button>
            <button
              type="button"
              className={`sa-btn ${activeTab === "approvals" ? "sa-btn-primary" : "sa-btn-secondary"}`}
              onClick={() => setActiveTab("approvals")}
            >
              Profile Update Approvals
              {pendingUpdatesCount > 0 ? ` (${pendingUpdatesCount})` : ""}
            </button>
          </div>
        </div>

        {activeTab === "approvals" ? (
          <ProfileUpdateApprovalsPanel
            variant="admin"
            refreshSignal={refreshSignal}
            onDataChanged={() => {
              loadData();
              onDataChanged?.();
            }}
          />
        ) : (
          <>
        <div className="sa-mini-stats">
          <div>
            <span>Total Visitors</span>
            <strong>{stats.total}</strong>
          </div>
          <div>
            <span>Pending Verification</span>
            <strong>{stats.pending}</strong>
          </div>
          <div>
            <span>Approved (Verified)</span>
            <strong>{stats.approved}</strong>
          </div>
          <div>
            <span>Rejected</span>
            <strong>{stats.rejected}</strong>
          </div>
          <div>
            <span>Deactivated</span>
            <strong>{stats.deactivated}</strong>
          </div>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search visitors by name, email, visitor ID, or relationship..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Verification"
              value={verificationFilter}
              onChange={(val) => {
                setVerificationFilter(val);
                setPage(1);
              }}
              options={["All", "Pending", "Verified", "Rejected"]}
            />
            <FilterDropdown
              label="Account"
              value={accountStatusFilter}
              onChange={(val) => {
                setAccountStatusFilter(val);
                setPage(1);
              }}
              options={["All", "Active", "Inactive"]}
            />
            <label className="sa-filter-group">
              <span>Registered</span>
              <input
                type="date"
                value={regDateFilter}
                onChange={(e) => {
                  setRegDateFilter(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <FilterDropdown
              label="Sort"
              value={sortOrder}
              onChange={(val) => {
                setSortOrder(val);
                setPage(1);
              }}
              options={[
                { value: "newest", label: "Newest First" },
                { value: "oldest", label: "Oldest First" },
                { value: "name-asc", label: "Name A–Z" },
                { value: "name-desc", label: "Name Z–A" },
              ]}
            />
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={pagedVisitors}
          keyField="_id"
          emptyTitle="No visitor records found"
          columns={[
            { key: "_id", header: "Visitor ID", render: (v) => <span className="sa-mono">#{v._id}</span> },
            {
              key: "_fullName",
              header: "Visitor",
              render: (v) => (
                <div>
                  <strong>{v._fullName}</strong>
                  <div className="sa-muted-xs">{v._email || `User Account #${v._userId ?? "—"}`}</div>
                </div>
              ),
            },
            {
              key: "contactNumber",
              header: "Contact & Relation",
              render: (v) => (
                <div>
                  <div>{v.contactNumber || v.phoneNumber || "—"}</div>
                  <div className="sa-muted-xs">{v.relationship || v.relationshipToPrisoner || "—"}</div>
                </div>
              ),
            },
            {
              key: "_createdAt",
              header: "Registered",
              render: (v) => formatDate(v._createdAt),
            },
            {
              key: "govId",
              header: "Government ID",
              render: (v) => (
                <span className="sa-encrypted-pill">
                  <Lock size={12} /> {v.validIDType || "ID"} · Encrypted
                </span>
              ),
            },
            {
              key: "_verificationStatus",
              header: "Verification",
              render: (v) => <StatusBadge status={v._verificationStatus} />,
            },
            {
              key: "_isActive",
              header: "Account Status",
              render: (v) => <StatusBadge status={v._isActive ? "Active" : "Inactive"} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (v) => (
                <div className="sa-row-actions">
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => openVisitorProfile(v)}
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-secondary"
                    onClick={() => setVerifyConfirmVisitor(v)}
                  >
                    <ShieldCheck size={14} /> Verify ID
                  </button>
                  {!v._isVerified && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-primary"
                      onClick={() => setApproveTarget(v)}
                    >
                      <CheckCircle2 size={14} /> Approve
                    </button>
                  )}
                  {!v._isRejected && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-danger-outline"
                      onClick={() => {
                        setRejectTarget(v);
                        setRejectReason("");
                        setRejectError("");
                      }}
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  )}
                  {v._userId && (
                    <button
                      type="button"
                      className={`sa-btn ${v._isActive ? "sa-btn-danger-outline" : "sa-btn-ghost"}`}
                      title={v._isActive ? "Deactivate visitor account" : "Activate visitor account"}
                      onClick={() =>
                        setAccountActionTarget({
                          type: v._isActive ? "deactivate" : "activate",
                          visitor: v,
                        })
                      }
                    >
                      {v._isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />

        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalRecords={filteredVisitors.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz);
            setPage(1);
          }}
        />
          </>
        )}
      </div>

      {/* Visitor Profile & Ephemeral Decrypted ID Modal */}
      <DetailsModal
        open={!!selectedVisitor}
        wide
        title={selectedVisitor?._fullName || "Visitor Profile"}
        subtitle={`Visitor ID #${selectedVisitor?._id} · Linked User Account #${selectedVisitor?._userId ?? "—"}`}
        onClose={closeVisitorProfile}
        footer={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={closeVisitorProfile}>
            Close & Clear View
          </button>
        }
      >
        {selectedVisitor && (
          <div className="sa-stack">
            <div className="sa-detail-grid">
              <div>
                <span>Visitor ID</span>
                <strong>#{selectedVisitor._id}</strong>
              </div>
              <div>
                <span>Full Name</span>
                <strong>{selectedVisitor._fullName}</strong>
              </div>
              <div>
                <span>Email Address</span>
                <strong>{selectedVisitor._email || "—"}</strong>
              </div>
              <div>
                <span>Registration Date</span>
                <strong>{formatDate(selectedVisitor._createdAt)}</strong>
              </div>
              <div>
                <span>Relationship</span>
                <strong>{selectedVisitor.relationship || selectedVisitor.relationshipToPrisoner || "—"}</strong>
              </div>
              <div>
                <span>Contact Number</span>
                <strong>{selectedVisitor.contactNumber || selectedVisitor.phoneNumber || "—"}</strong>
              </div>
              <div>
                <span>Verification Status</span>
                <StatusBadge status={selectedVisitor._verificationStatus} />
              </div>
              <div>
                <span>Account Status</span>
                <StatusBadge status={selectedVisitor._isActive ? "Active" : "Inactive"} />
              </div>
              {selectedVisitor._isRejected && (
                <div style={{ gridColumn: "1 / -1" }}>
                  <span>Rejection Reason</span>
                  <strong>{selectedVisitor._rejectionReason || "No reason recorded."}</strong>
                </div>
              )}
            </div>

            {/* Audited Verification ID Box */}
            <div className="sa-verify-box">
              <div className="sa-verify-box-head">
                <strong>Government Identification Verification ({selectedVisitor.validIDType || "ID"})</strong>
                {!decryptedIdValue ? (
                  <button
                    type="button"
                    className="sa-btn sa-btn-primary"
                    onClick={() => setVerifyConfirmVisitor(selectedVisitor)}
                  >
                    <Eye size={15} /> Reveal Decrypted ID (Logged)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => setDecryptedIdValue("")}
                  >
                    <EyeOff size={15} /> Mask ID
                  </button>
                )}
              </div>

              {decryptedIdValue ? (
                <div className="sa-decrypted-value">
                  <span>Decrypted Verification ID:</span>
                  <code>{decryptedIdValue}</code>
                  <small>Access logged under audit action VIEW_VERIFICATION_ID.</small>
                </div>
              ) : (
                <p className="sa-muted-xs">
                  Protected under AES-256-GCM. Click “Reveal Decrypted ID” to request server-side decryption.
                </p>
              )}

              {decryptError && <div className="sa-form-error">{decryptError}</div>}
            </div>

            <div>
              <h4>Associated Visitation Appointments ({selectedVisitor._appointments.length})</h4>
              {selectedVisitor._appointments.length === 0 ? (
                <p className="sa-muted-xs">No visitation appointments recorded for this visitor.</p>
              ) : (
                <ul className="sa-simple-list">
                  {selectedVisitor._appointments.map((a, i) => (
                    <li key={a.appointmentID ?? i}>
                      <strong>Appointment #{a.appointmentID ?? a.appointmentId}</strong> · Prisoner #
                      {a.prisonerID ?? a.prisonerId} ·{" "}
                      {a.appointmentDate ? String(a.appointmentDate).slice(0, 10) : "—"} (
                      {a.startTime || "—"} – {a.endTime || "—"}) ·{" "}
                      <StatusBadge status={a.status || "Pending"} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DetailsModal>

      {/* Audit-Logged Decryption Confirmation */}
      <ConfirmationModal
        open={!!verifyConfirmVisitor}
        title="Audit-Logged ID Decryption"
        message={`Viewing the plaintext government identification number for "${verifyConfirmVisitor?._fullName}" will record a VIEW_VERIFICATION_ID entry with your user ID in AuditLogs. Proceed?`}
        confirmLabel="Decrypt & View ID"
        variant="primary"
        busy={decrypting}
        onConfirm={handleAuthorizedDecrypt}
        onCancel={() => setVerifyConfirmVisitor(null)}
      />

      {/* Visitor Account Approval Confirmation */}
      <ConfirmationModal
        open={!!approveTarget}
        title="Approve Visitor Account?"
        message={`Verify and approve "${approveTarget?._fullName}" (#${approveTarget?._id})? This sets verification status to Verified, activates their account if pending, and allows visitation booking.`}
        confirmLabel="Approve Visitor"
        variant="primary"
        busy={busy}
        onConfirm={handleConfirmApprove}
        onCancel={() => setApproveTarget(null)}
      />

      {/* Visitor Account Rejection Modal (Requires Reason) */}
      <DetailsModal
        open={!!rejectTarget}
        title={`Reject Visitor Account: ${rejectTarget?._fullName || ""}`}
        subtitle={`Visitor ID #${rejectTarget?._id || ""} · Verification decision will be shown to the visitor.`}
        onClose={() => setRejectTarget(null)}
      >
        <form onSubmit={handleConfirmReject} className="sa-form">
          <label className="sa-field">
            <span>Rejection Reason *</span>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value);
                if (rejectError) setRejectError("");
              }}
              placeholder="Explain why this visitor verification was rejected (e.g., blurry or mismatched government ID)..."
            />
          </label>
          {rejectError && <div className="sa-form-error">{rejectError}</div>}
          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={busy}
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-danger" disabled={busy}>
              {busy ? "Rejecting..." : "Confirm Rejection"}
            </button>
          </div>
        </form>
      </DetailsModal>

      {/* Visitor Account Activate / Deactivate Confirmation */}
      <ConfirmationModal
        open={!!accountActionTarget}
        title={
          accountActionTarget?.type === "deactivate"
            ? "Deactivate Visitor Account?"
            : "Activate Visitor Account?"
        }
        message={
          accountActionTarget?.type === "deactivate"
            ? `Deactivating "${accountActionTarget?.visitor?._fullName}" blocks sign-in and all protected actions until reactivated.`
            : `Restore active account access for "${accountActionTarget?.visitor?._fullName}"?`
        }
        confirmLabel={
          accountActionTarget?.type === "deactivate" ? "Deactivate Account" : "Activate Account"
        }
        variant={accountActionTarget?.type === "deactivate" ? "danger" : "primary"}
        busy={busy}
        onConfirm={handleConfirmAccountStatus}
        onCancel={() => setAccountActionTarget(null)}
      />
    </div>
  );
}

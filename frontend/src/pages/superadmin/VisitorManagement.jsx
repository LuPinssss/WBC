import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

export default function VisitorManagement({ subView = "visitors-records", globalSearch = "", refreshSignal }) {
  const [visitors, setVisitors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedVisitor, setSelectedVisitor] = useState(null);

  // Ephemeral decrypted verification ID (cleared immediately when modal closes)
  const [verifyConfirmVisitor, setVerifyConfirmVisitor] = useState(null);
  const [decryptedIdValue, setDecryptedIdValue] = useState("");
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [vRes, aRes] = await Promise.allSettled([
        wbcApi.visitors.getAll(),
        wbcApi.visitAppointments.getAll(),
      ]);
      if (vRes.status === "rejected") throw vRes.reason;

      setVisitors(unwrapList(vRes.value));
      setAppointments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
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
      const fullName =
        v.fullName ||
        [v.firstName, v.lastName].filter(Boolean).join(" ") ||
        v.user?.fullName ||
        `Visitor #${id}`;
      const vAppointments = appointments.filter((a) => (a.visitorID ?? a.visitorId) === id);
      const verificationStatus = v.verificationStatus || "Pending";
      const isVerified = String(verificationStatus).toLowerCase() === "verified";

      return {
        ...v,
        _id: id,
        _fullName: fullName,
        _appointments: vAppointments,
        _isVerified: isVerified,
        _verificationStatus: verificationStatus,
      };
    });
  }, [visitors, appointments]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  // Search strictly by visitor name/ID/relationship — NEVER by encrypted ID ciphertext
  const filteredVisitors = useMemo(() => {
    return enrichedVisitors.filter((v) => {
      if (effectiveSearch) {
        const hay = `${v._id} ${v._fullName} ${v.relationship || ""} ${v.contactNumber || ""}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [enrichedVisitors, effectiveSearch]);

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

  return (
    <div className="sa-stack">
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
              {subView === "visitors-verification"
                ? "Visitor Identity Verification"
                : subView === "visitors-id"
                ? "Encrypted Visitor ID Management"
                : "Registered Visitor Directory"}
            </h3>
            <p className="sa-card-sub">
              Search visitors by name or ID, inspect visitation history, and perform audited identity verification.
            </p>
          </div>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search visitors by name, visitor ID, or relationship..."
          />
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={filteredVisitors}
          keyField="_id"
          emptyTitle="No visitor records found"
          columns={[
            { key: "_id", header: "Visitor ID", render: (v) => <span className="sa-mono">#{v._id}</span> },
            {
              key: "_fullName",
              header: "Visitor Name",
              render: (v) => (
                <div>
                  <strong>{v._fullName}</strong>
                  <div className="sa-muted-xs">User Account #{v.userID ?? v.userId ?? "—"}</div>
                </div>
              ),
            },
            {
              key: "relationship",
              header: "Relationship",
              render: (v) => v.relationship || v.relationshipToPrisoner || "—",
            },
            {
              key: "contactNumber",
              header: "Contact",
              render: (v) => v.contactNumber || v.phoneNumber || "—",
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
              key: "_appointments",
              header: "Appointments",
              render: (v) => `${v._appointments.length} visit(s)`,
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
                    Profile & History
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-secondary"
                    onClick={() => setVerifyConfirmVisitor(v)}
                  >
                    <ShieldCheck size={14} /> Verify ID
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Visitor Profile & Ephemeral Decrypted ID Modal */}
      <DetailsModal
        open={!!selectedVisitor}
        wide
        title={selectedVisitor?._fullName || "Visitor Profile"}
        subtitle={`Visitor ID #${selectedVisitor?._id} · Linked User Account #${selectedVisitor?.userID ?? "—"}`}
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
                <span>Relationship</span>
                <strong>{selectedVisitor.relationship || selectedVisitor.relationshipToPrisoner || "—"}</strong>
              </div>
              <div>
                <span>Contact Number</span>
                <strong>{selectedVisitor.contactNumber || selectedVisitor.phoneNumber || "—"}</strong>
              </div>
            </div>

            {/* Audited Verification ID Box */}
            <div className="sa-verify-box">
              <div className="sa-verify-box-head">
                <strong>Government Identification Verification</strong>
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
        message={`Viewing the plaintext government identification number for "${verifyConfirmVisitor?._fullName}" will record a VIEW_VERIFICATION_ID entry with your Super Admin user ID in AuditLogs. Proceed?`}
        confirmLabel="Decrypt & View ID"
        variant="primary"
        busy={decrypting}
        onConfirm={handleAuthorizedDecrypt}
        onCancel={() => setVerifyConfirmVisitor(null)}
      />
    </div>
  );
}
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, LogIn, LogOut, XCircle } from "lucide-react";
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
import {
  formatSlotTimeLabel,
  getSlotRuleForTime,
  parseVisitorCountFromPurpose,
} from "../../constants/visitationSlots";

const SUBVIEW_STATUS_MAP = {
  "visitation-all": "All",
  "visitation-pending": "Pending",
  "visitation-approved": "Approved",
  "visitation-rejected": "Rejected",
  "visitation-history": "Completed",
};

export default function VisitationManagement({
  subView = "visitation-all",
  globalSearch = "",
  refreshSignal,
  onDataChanged,
}) {
  const [appointments, setAppointments] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [prisoners, setPrisoners] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(SUBVIEW_STATUS_MAP[subView] || "All");
  const [sortOrder, setSortOrder] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [detailAppt, setDetailAppt] = useState(null);
  const [actionModal, setActionModal] = useState(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStatusFilter(SUBVIEW_STATUS_MAP[subView] || "All");
  }, [subView]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [aRes, vRes, pRes] = await Promise.allSettled([
        wbcApi.visitAppointments.getAll(),
        wbcApi.visitors.getAll(),
        wbcApi.prisoners.getAll(),
      ]);
      if (aRes.status === "rejected") throw aRes.reason;

      setAppointments(unwrapList(aRes.value));
      setVisitors(vRes.status === "fulfilled" ? unwrapList(vRes.value) : []);
      setPrisoners(pRes.status === "fulfilled" ? unwrapList(pRes.value) : []);
    } catch (err) {
      setError(err.message || "Failed to load visitation appointments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const visitorMap = useMemo(() => {
    const map = new Map();
    visitors.forEach((v) => {
      const id = v.visitorID ?? v.visitorId ?? v.id;
      const name = v.fullName || [v.firstName, v.lastName].filter(Boolean).join(" ") || `Visitor #${id}`;
      map.set(id, name);
    });
    return map;
  }, [visitors]);

  const prisonerMap = useMemo(() => {
    const map = new Map();
    prisoners.forEach((p) => {
      const id = p.prisonerID ?? p.prisonerId ?? p.id;
      const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${id}`;
      map.set(id, name);
    });
    return map;
  }, [prisoners]);

  const enrichedAppointments = useMemo(() => {
    return appointments.map((a) => {
      const id = a.appointmentID ?? a.appointmentId ?? a.id;
      const vid = a.visitorID ?? a.visitorId;
      const pid = a.prisonerID ?? a.prisonerId;
      return {
        ...a,
        _id: id,
        _visitorId: vid,
        _prisonerId: pid,
        _visitorName: a.visitorName || visitorMap.get(vid) || `Visitor #${vid}`,
        _prisonerName: a.prisonerName || prisonerMap.get(pid) || `Prisoner #${pid}`,
        _slotRule: getSlotRuleForTime(a.startTime ?? a.StartTime),
        _slotLabel: formatSlotTimeLabel(a.startTime ?? a.StartTime, a.endTime ?? a.EndTime),
        _visitorCount: parseVisitorCountFromPurpose(a.purpose ?? a.Purpose) || 1,
        _status: a.status || "Pending",
      };
    });
  }, [appointments, visitorMap, prisonerMap]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = enrichedAppointments.filter((a) => {
      if (statusFilter !== "All" && a._status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (effectiveSearch) {
        const hay = `${a._id} ${a._visitorName} ${a._prisonerName} ${a._status} ${a.appointmentDate || ""}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortOrder === "oldest") {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return ta - tb || Number(a._id) - Number(b._id);
      }
      if (sortOrder === "name-asc") {
        return a._visitorName.localeCompare(b._visitorName);
      }
      if (sortOrder === "name-desc") {
        return b._visitorName.localeCompare(a._visitorName);
      }
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || Number(b._id) - Number(a._id);
    });
    return sorted;
  }, [enrichedAppointments, statusFilter, sortOrder, effectiveSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedAppointments = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const executeAppointmentAction = async () => {
    if (!actionModal) return;
    const { type, appt } = actionModal;
    setModalError("");

    if (type === "reject" && !decisionNote.trim()) {
      setModalError("A rejection reason is required when rejecting an appointment.");
      return;
    }

    setBusy(true);
    try {
      if (type === "approve") {
        await wbcApi.visitAppointments.approve(appt._id, { remarks: decisionNote.trim() || undefined });
        setNotice(`Approved visit appointment #${appt._id}.`);
      } else if (type === "reject") {
        await wbcApi.visitAppointments.reject(appt._id, {
          reason: decisionNote.trim(),
          remarks: decisionNote.trim(),
        });
        setNotice(`Rejected visit appointment #${appt._id}.`);
      } else if (type === "checkin") {
        await wbcApi.visitAppointments.checkIn(appt._id);
        setNotice(`Checked in visitor for appointment #${appt._id}.`);
      } else if (type === "checkout") {
        await wbcApi.visitAppointments.checkOut(appt._id);
        setNotice(`Checked out visitor for appointment #${appt._id}.`);
      }
      setActionModal(null);
      setDecisionNote("");
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || `Failed to ${type} appointment #${appt._id}.`);
      setActionModal(null);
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

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Visitation Appointments & Approval Queue</h3>
            <p className="sa-card-sub">
              Review visitation requests, verify time ranges, and manage visitor check-in / check-out workflows.
            </p>
          </div>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search by appointment ID, visitor, or prisoner..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              options={["All", "Pending", "Approved", "CheckedIn", "Completed", "Rejected", "Cancelled"]}
            />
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
                { value: "name-asc", label: "Visitor A–Z" },
                { value: "name-desc", label: "Visitor Z–A" },
              ]}
            />
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={pagedAppointments}
          keyField="_id"
          emptyTitle="No visitation appointments match this filter"
          columns={[
            { key: "_id", header: "Appt ID", render: (a) => <span className="sa-mono">#{a._id}</span> },
            {
              key: "_visitorName",
              header: "Visitor",
              render: (a) => (
                <div>
                  <strong>{a._visitorName}</strong>
                  <div className="sa-muted-xs">Visitor #{a._visitorId}</div>
                </div>
              ),
            },
            {
              key: "_prisonerName",
              header: "Prisoner",
              render: (a) => (
                <div>
                  <strong>{a._prisonerName}</strong>
                  <div className="sa-muted-xs">Prisoner #{a._prisonerId}</div>
                </div>
              ),
            },
            {
              key: "schedule",
              header: "Scheduled Date & Time",
              render: (a) => (
                <div>
                  <strong>{a.appointmentDate ? String(a.appointmentDate).slice(0, 10) : "—"}</strong>
                  <div className="sa-muted-xs">
                    {a._slotLabel} ({a._slotRule?.period}) · {a._visitorCount} visitor(s)
                  </div>
                </div>
              ),
            },
            {
              key: "attendance",
              header: "Actual Check-In / Out",
              render: (a) => (
                <div className="sa-muted-xs">
                  <div>In: {a.checkInTime ? new Date(a.checkInTime).toLocaleString() : "—"}</div>
                  <div>Out: {a.checkOutTime ? new Date(a.checkOutTime).toLocaleString() : "—"}</div>
                </div>
              ),
            },
            {
              key: "_status",
              header: "Status",
              render: (a) => <StatusBadge status={a._status} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (a) => {
                const st = a._status.toLowerCase();
                return (
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-btn sa-btn-ghost"
                      onClick={() => setDetailAppt(a)}
                    >
                      Details
                    </button>
                    {st === "pending" && (
                      <>
                        <button
                          type="button"
                          className="sa-btn sa-btn-primary"
                          onClick={() => {
                            setDecisionNote("");
                            setModalError("");
                            setActionModal({ type: "approve", appt: a });
                          }}
                        >
                          <CheckCircle2 size={14} /> Approve
                        </button>
                        <button
                          type="button"
                          className="sa-btn sa-btn-danger-outline"
                          onClick={() => {
                            setDecisionNote("");
                            setModalError("");
                            setActionModal({ type: "reject", appt: a });
                          }}
                        >
                          <XCircle size={14} /> Reject
                        </button>
                      </>
                    )}
                    {st === "approved" && !(a.checkInTime ?? a.checkedInAt) && (
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary"
                        onClick={() => setActionModal({ type: "checkin", appt: a })}
                      >
                        <LogIn size={14} /> Check In
                      </button>
                    )}
                    {(st === "checkedin" ||
                      st === "checked-in" ||
                      (st === "approved" &&
                        (a.checkInTime ?? a.checkedInAt) &&
                        !(a.checkOutTime ?? a.checkedOutAt))) && (
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary"
                        onClick={() => setActionModal({ type: "checkout", appt: a })}
                      >
                        <LogOut size={14} /> Check Out
                      </button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />

        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalRecords={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz);
            setPage(1);
          }}
        />
      </div>

      {/* Appointment Details Modal */}
      <DetailsModal
        open={!!detailAppt}
        title={`Visit Appointment #${detailAppt?._id || ""}`}
        subtitle={`Status: ${detailAppt?._status || ""}`}
        onClose={() => setDetailAppt(null)}
        footer={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setDetailAppt(null)}>
            Close
          </button>
        }
      >
        {detailAppt && (
          <div className="sa-detail-grid">
            <div>
              <span>Appointment ID</span>
              <strong>#{detailAppt._id}</strong>
            </div>
            <div>
              <span>Status</span>
              <StatusBadge status={detailAppt._status} />
            </div>
            <div>
              <span>Visitor</span>
              <strong>
                {detailAppt._visitorName} (#{detailAppt._visitorId})
              </strong>
            </div>
            <div>
              <span>Prisoner</span>
              <strong>
                {detailAppt._prisonerName} (#{detailAppt._prisonerId})
              </strong>
            </div>
            <div>
              <span>Appointment Date</span>
              <strong>
                {detailAppt.appointmentDate ? String(detailAppt.appointmentDate).slice(0, 10) : "—"}
              </strong>
            </div>
            <div>
              <span>Scheduled Time Window</span>
              <strong>
                {detailAppt.startTime || "—"} – {detailAppt.endTime || "—"}
              </strong>
            </div>
            <div>
              <span>Actual Check-In Time</span>
              <strong>
                {detailAppt.checkInTime ? new Date(detailAppt.checkInTime).toLocaleString() : "—"}
              </strong>
            </div>
            <div>
              <span>Actual Check-Out Time</span>
              <strong>
                {detailAppt.checkOutTime ? new Date(detailAppt.checkOutTime).toLocaleString() : "—"}
              </strong>
            </div>
            <div>
              <span>Purpose / Notes</span>
              <strong>{detailAppt.purpose || detailAppt.remarks || "—"}</strong>
            </div>
            <div>
              <span>Reviewed By</span>
              <strong>
                {detailAppt.approvedByName ||
                  (detailAppt.approvedByUserID ? `User #${detailAppt.approvedByUserID}` : "—")}
              </strong>
            </div>
            <div>
              <span>Checked In By</span>
              <strong>{detailAppt.checkedInByName || "—"}</strong>
            </div>
            <div>
              <span>Checked Out By</span>
              <strong>{detailAppt.checkedOutByName || "—"}</strong>
            </div>
            {detailAppt.rejectionReason && (
              <div style={{ gridColumn: "1 / -1" }}>
                <span>Rejection Reason</span>
                <strong>{detailAppt.rejectionReason}</strong>
              </div>
            )}
          </div>
        )}
      </DetailsModal>

      {/* Approve / Reject Modal with Note */}
      <DetailsModal
        open={actionModal?.type === "approve" || actionModal?.type === "reject"}
        title={
          actionModal?.type === "approve"
            ? `Approve Appointment #${actionModal?.appt?._id}`
            : `Reject Appointment #${actionModal?.appt?._id}`
        }
        subtitle={`${actionModal?.appt?._visitorName} visiting ${actionModal?.appt?._prisonerName}`}
        onClose={() => setActionModal(null)}
      >
        <div className="sa-form">
          <label className="sa-field">
            <span>Review Remarks {actionModal?.type === "reject" ? "* (Required)" : "(Optional)"}</span>
            <textarea
              rows={3}
              required={actionModal?.type === "reject"}
              value={decisionNote}
              onChange={(e) => {
                setDecisionNote(e.target.value);
                if (modalError) setModalError("");
              }}
              placeholder="Enter administrative review notes..."
            />
          </label>
          {modalError && <div className="sa-form-error">{modalError}</div>}
          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setActionModal(null)}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`sa-btn ${actionModal?.type === "reject" ? "sa-btn-danger" : "sa-btn-primary"}`}
              onClick={executeAppointmentAction}
              disabled={busy}
            >
              {busy
                ? "Submitting..."
                : actionModal?.type === "approve"
                ? "Confirm Approval"
                : "Confirm Rejection"}
            </button>
          </div>
        </div>
      </DetailsModal>

      {/* Check-In / Check-Out Confirmation */}
      <ConfirmationModal
        open={actionModal?.type === "checkin" || actionModal?.type === "checkout"}
        title={
          actionModal?.type === "checkin"
            ? "Record Visitor Check-In?"
            : "Record Visitor Check-Out?"
        }
        message={`Confirm ${
          actionModal?.type === "checkin" ? "check-in" : "check-out"
        } for ${actionModal?.appt?._visitorName} (Appointment #${actionModal?.appt?._id})?`}
        confirmLabel={actionModal?.type === "checkin" ? "Confirm Check-In" : "Confirm Check-Out"}
        variant="primary"
        busy={busy}
        onConfirm={executeAppointmentAction}
        onCancel={() => setActionModal(null)}
      />
    </div>
  );
}
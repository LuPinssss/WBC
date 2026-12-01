import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Pencil,
  ShieldAlert,
  ArrowUpRight,
  UserMinus,
  Camera,
} from "lucide-react";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";
import { DetailSkeleton } from "../../components/Skeleton";

const TABS = [
  { id: "profile", label: "Profile & Case" },
  { id: "security", label: "Security & Separation" },
  { id: "cell", label: "Cell Assignment" },
  { id: "history", label: "Assignment History" },
];

function formatSentenceDuration(prisoner) {
  const rawStr = String(prisoner?.sentenceYears ?? "").trim();
  const rawYears = Number(rawStr);
  const monthsFromDb = Number(prisoner?.sentenceMonths ?? 0);

  if (rawStr === "0.5" && monthsFromDb === 0) return "5 months";
  if (rawStr === "0.10" && monthsFromDb === 0) return "10 months";
  if (rawStr === "0.11" && monthsFromDb === 0) return "11 months";

  const wholeYears = Math.floor(Math.max(0, rawYears));
  const fraction = Number((Math.max(0, rawYears) - wholeYears).toFixed(4));
  let months = monthsFromDb;

  if (months === 0 && fraction > 0) {
    months = fraction === 0.5 ? 5 : Math.max(1, Math.floor(fraction * 10));
  }

  const parts = [];
  if (wholeYears > 0) {
    parts.push(`${wholeYears} ${wholeYears === 1 ? "year" : "years"}`);
  }
  if (months > 0) {
    parts.push(`${months} ${months === 1 ? "month" : "months"}`);
  }

  return parts.length > 0 ? parts.join(", ") : "—";
}

export default function PrisonerDetails() {
  const { id } = useParams();
  const {
    prisoners,
    cells,
    cellHistory,
    loading,
    error,
    removePrisonerFromCell,
    getActiveRestrictionsForPrisoner,
  } = usePrisoners();
  const [activeTab, setActiveTab] = useState("profile");
  const [actionError, setActionError] = useState("");

  const prisoner = prisoners.find(
    (p) => String(p.id) === String(id) || String(p.prisonerID) === String(id)
  );

  if (loading && !prisoner) {
    return <DetailSkeleton tabs={4} rowsPerCard={6} />;
  }

  if (error && !prisoner) {
    return (
      <div className="e-page">
        <Link to="/employee/prisoners" className="e-back-link">
          <ArrowLeft size={16} /> Back to Prisoner List
        </Link>
        <div className="e-alert-box is-danger">{error}</div>
      </div>
    );
  }

  if (!prisoner) {
    return (
      <div className="e-page">
        <p className="e-empty">Prisoner record "{id}" was not found.</p>
        <Link to="/employee/prisoners" className="e-back-link">
          <ArrowLeft size={16} /> Back to Prisoner List
        </Link>
      </div>
    );
  }

  const assignedCell = cells.find(
    (c) => String(c.id) === String(prisoner.currentCell)
  );
  const activeRules = getActiveRestrictionsForPrisoner(prisoner.id);
  const historyRows = cellHistory[prisoner.id] || [];

  const singleCellCandidates = cells.filter(
    (c) =>
      c.isSingleCell &&
      c.status !== "Maintenance" &&
      c.occupants.length === 0 &&
      (prisoner.classification === "Maximum" || prisoner.classification === "High"
        ? c.classification === "Maximum" || c.classification === "High"
        : c.classification !== "Maximum" && c.classification !== "High")
  );

  async function handleRemoveFromCell() {
    setActionError("");
    const cellLabel = assignedCell?.displayId || assignedCell?.name || prisoner.currentCell;
    const ok = window.confirm(
      `Remove ${prisoner.firstName} ${prisoner.lastName} from ${cellLabel}? This change will be recorded in their assignment history.`
    );
    if (!ok) return;

    const res = await removePrisonerFromCell(
      prisoner.id,
      "Removed from cell via Prisoner Details"
    );
    if (res && !res.ok) {
      setActionError(res.error || "Failed to remove prisoner from cell.");
    }
  }

  return (
    <div className="e-page">
      <Link to="/employee/prisoners" className="e-back-link">
        <ArrowLeft size={16} /> Back to Prisoner List
      </Link>

      {actionError && (
        <div className="e-alert-box is-danger" role="alert" style={{ marginBottom: 16 }}>
          {actionError}
        </div>
      )}

      <div className="e-head-row">
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div className="e-photo-box" aria-label="Inmate photo placeholder">
            <Camera size={26} />
            <span>Inmate Photo</span>
            <span>{prisoner.displayId || prisoner.id}</span>
          </div>
          <div>
            <h1>
              {prisoner.firstName} {prisoner.lastName}
            </h1>
            <p>
              ID: <strong>{prisoner.displayId || prisoner.id}</strong> • Case:{" "}
              <strong>{prisoner.caseNumber || "—"}</strong> •{" "}
              {prisoner.classification} Security • Status:{" "}
              <strong>{prisoner.status}</strong>
            </p>
          </div>
        </div>

        <div className="e-head-actions">
          <Link
            to={`/employee/prisoners/${prisoner.id}/edit`}
            className="e-btn e-btn-primary"
          >
            <Pencil size={16} />
            Edit Record
          </Link>
        </div>
      </div>

      <div
        className="e-tabs"
        role="tablist"
        aria-label="Prisoner detail sections"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`e-tab-btn ${activeTab === t.id ? "is-active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "profile" && (
        <div className="e-detail-grid">
          <section className="e-card">
            <h2>Personal Profile</h2>
            <dl className="e-dl">
              <div className="e-dl-row">
                <dt>Full Name</dt>
                <dd>
                  {prisoner.firstName} {prisoner.lastName}
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Date of Birth</dt>
                <dd>{prisoner.dateOfBirth || "—"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Gender</dt>
                <dd>{prisoner.gender || "—"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Address</dt>
                <dd>{prisoner.address || "Not recorded"}</dd>
              </div>
            </dl>
          </section>

          <section className="e-card">
            <h2>Legal & Case Information</h2>
            <dl className="e-dl">
              <div className="e-dl-row">
                <dt>Case / Docket Number</dt>
                <dd>
                  <strong>{prisoner.caseNumber || "—"}</strong>
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Primary Offense</dt>
                <dd>{prisoner.offense || "—"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Sentence Duration</dt>
                <dd>{formatSentenceDuration(prisoner)}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Sentencing Court</dt>
                <dd>{prisoner.court || "Not specified"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Admission Date</dt>
                <dd>{prisoner.admissionDate || "—"}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {activeTab === "security" && (
        <section className="e-card" style={{ maxWidth: "680px" }}>
          <h2>Security Classification & Restrictions</h2>
          <dl className="e-dl">
            <div className="e-dl-row">
              <dt>Classification Level</dt>
              <dd>{prisoner.classification} Security</dd>
            </div>
            <div className="e-dl-row">
              <dt>Custody Status</dt>
              <dd>{prisoner.status}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Separation Restrictions</dt>
              <dd>
                {activeRules.length > 0 ? (
                  <span className="e-badge-warn">
                    <ShieldAlert size={13} style={{ marginRight: 4 }} />
                    {activeRules.length} Active Rule(s)
                  </span>
                ) : (
                  "None"
                )}
              </dd>
            </div>
          </dl>

          {activeRules.length > 0 && (
            <div className="e-empty" style={{ marginTop: "16px" }}>
              <strong>Active Separation Pairs:</strong>
              <ul style={{ margin: "8px 0 12px", paddingLeft: "18px" }}>
                {activeRules.map((r) => {
                  const otherId =
                    Number(r.prisonerA) === Number(prisoner.id)
                      ? r.prisonerB
                      : r.prisonerA;
                  return (
                    <li key={r.id}>
                      <strong>{r.displayId || r.id}</strong> ({r.level}) with{" "}
                      <strong>{formatDisplayId("P", otherId)}</strong>: {r.reason}
                    </li>
                  );
                })}
              </ul>
              <Link to="/employee/restrictions" className="e-btn e-btn-outline">
                Manage Separation Restrictions <ArrowUpRight size={15} />
              </Link>
            </div>
          )}
        </section>
      )}

      {activeTab === "cell" && (
        <section className="e-card" style={{ maxWidth: "680px" }}>
          <h2>Current Cell Assignment</h2>

          <div className="e-alert-box" style={{ marginBottom: "16px" }}>
            <strong>Recommended Housing Type:</strong>{" "}
            {prisoner.classification === "Maximum" ||
            prisoner.classification === "High" ||
            prisoner.status === "Isolation" ||
            activeRules.length > 0 ? (
              <>
                <strong>Single Cell</strong> is strongly recommended due to{" "}
                {prisoner.classification} security classification
                {activeRules.length > 0 ? " and active separation restrictions" : ""}.{" "}
                {singleCellCandidates.length > 0 ? (
                  <span>
                    Available single cell(s):{" "}
                    <strong>
                      {singleCellCandidates
                        .map((c) => c.displayId || c.name || c.id)
                        .join(", ")}
                    </strong>
                    .
                  </span>
                ) : (
                  <span>
                    No empty compatible single cells available yet —{" "}
                    <Link to="/employee/cells/new" style={{ fontWeight: 600 }}>
                      create a Single Cell
                    </Link>
                    .
                  </span>
                )}
              </>
            ) : (
              <>
                Eligible for <strong>Single Cell</strong> or{" "}
                <strong>Shared {prisoner.classification} Cell</strong>.
              </>
            )}
          </div>

          {prisoner.currentCell ? (
            <>
              <p>
                Currently housed in{" "}
                <Link to={`/employee/cells/${prisoner.currentCell}`}>
                  <strong>{assignedCell?.displayId || prisoner.currentCell}</strong>
                </Link>
                {assignedCell ? ` (${assignedCell.name})` : ""}.
              </p>
              {prisoner.tempMaintenanceFrom && (
                <div className="e-alert-box" style={{ marginTop: 12 }}>
                  <strong>Temporary Maintenance Transfer:</strong> Relocated
                  temporarily from{" "}
                  <strong>{formatDisplayId("C", prisoner.tempMaintenanceFrom)}</strong> while
                  maintenance is underway.
                </div>
              )}
              <div className="e-head-actions" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="e-btn e-btn-danger"
                  onClick={handleRemoveFromCell}
                >
                  <UserMinus size={16} />
                  Remove from Cell
                </button>
                <Link
                  to={`/employee/assignments/new?prisoner=${prisoner.id}`}
                  className="e-btn e-btn-outline"
                >
                  Reassign Cell <ArrowUpRight size={16} />
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="e-soft">This prisoner is currently unassigned.</p>
              <Link
                to={`/employee/assignments/new?prisoner=${prisoner.id}`}
                className="e-btn e-btn-primary"
                style={{ marginTop: "12px" }}
              >
                Assign to Cell <ArrowUpRight size={16} />
              </Link>
            </>
          )}
        </section>
      )}

      {activeTab === "history" && (
        <div className="e-table-wrap">
          <table className="e-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Cell / Location</th>
                <th>Action / Reason</th>
                <th>Recorded By</th>
              </tr>
            </thead>
            <tbody>
              {historyRows.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: "center", padding: "24px" }}>
                    No assignment history recorded in this session yet.
                  </td>
                </tr>
              ) : (
                historyRows.map((h) => (
                  <tr key={h.id}>
                    <td>{h.date}</td>
                    <td>
                      <strong>{h.cell}</strong>
                    </td>
                    <td>{h.action}</td>
                    <td>{h.officer}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, ShieldAlert, ArrowUpRight } from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";

const TABS = [
  { id: "profile", label: "Profile & Case" },
  { id: "security", label: "Security & Separation" },
  { id: "cell", label: "Cell Assignment" },
  { id: "history", label: "Assignment History" },
];

export default function PrisonerDetails() {
  const { id } = useParams();
  const { prisoners } = usePrisoners();
  const [activeTab, setActiveTab] = useState("profile");

  const prisoner = prisoners.find((p) => p.id === id);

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

  return (
    <div className="e-page">
      <Link to="/employee/prisoners" className="e-back-link">
        <ArrowLeft size={16} /> Back to Prisoner List
      </Link>

      <div className="e-head-row">
        <div>
          <h1>
            {prisoner.firstName} {prisoner.lastName}
          </h1>
          <p>
            ID: <strong>{prisoner.id}</strong> • {prisoner.classification}{" "}
            Security • Status: <strong>{prisoner.status}</strong>
          </p>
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

      {/* Navigation Tabs */}
      <div className="e-tabs" role="tablist" aria-label="Prisoner detail sections">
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

      {/* Tab 1: Profile & Case */}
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
                <dd>{prisoner.dateOfBirth}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Gender</dt>
                <dd>{prisoner.gender}</dd>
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
                <dt>Case Number</dt>
                <dd>{prisoner.caseNumber}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Primary Offense</dt>
                <dd>{prisoner.offense}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Sentence Duration</dt>
                <dd>{prisoner.sentenceYears} years</dd>
              </div>
              <div className="e-dl-row">
                <dt>Sentencing Court</dt>
                <dd>{prisoner.court || "Not specified"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Admission Date</dt>
                <dd>{prisoner.admissionDate}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {/* Tab 2: Security & Separation */}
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
              <dt>Separation Restriction</dt>
              <dd>
                {prisoner.separationFlag ? (
                  <span className="e-badge-warn">
                    <ShieldAlert size={13} style={{ marginRight: 4 }} />
                    Flagged
                  </span>
                ) : (
                  "None"
                )}
              </dd>
            </div>
          </dl>

          {prisoner.separationFlag && (
            <div className="e-empty" style={{ marginTop: "16px" }}>
              <strong>Restriction Reason:</strong> {prisoner.separationNote}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Cell Assignment */}
      {activeTab === "cell" && (
        <section className="e-card" style={{ maxWidth: "680px" }}>
          <h2>Current Cell Assignment</h2>
          {prisoner.currentCell ? (
            <p>
              Currently housed in <strong>{prisoner.currentCell}</strong>.
            </p>
          ) : (
            <>
              <p className="e-soft">
                This prisoner has not been assigned to a cell yet.
              </p>
              <Link
                to="/employee/assignments"
                className="e-btn e-btn-primary"
                style={{ marginTop: "12px" }}
              >
                Go to Cell Assignments <ArrowUpRight size={16} />
              </Link>
            </>
          )}
        </section>
      )}

      {/* Tab 4: Assignment History */}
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
              <tr>
                <td>{prisoner.admissionDate}</td>
                <td>Intake Holding</td>
                <td>Initial admission booking ({prisoner.caseNumber})</td>
                <td>Facility Officer</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
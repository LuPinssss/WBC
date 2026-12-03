import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, Pencil, User } from "lucide-react";
import { useVisitors } from "../../data/VisitorContext";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";
import { DetailSkeleton } from "../../components/Skeleton";

export default function VisitorDetails() {
  const { id } = useParams();
  const location = useLocation();
  const noticeMsg = location.state?.notice || "";
  const numId = Number(id);
  const { visitors, appointments, loading, error, revealVerificationId } = useVisitors();
  const { prisoners } = usePrisoners();

  const [revealed, setRevealed] = useState(null); // { type, number }
  const [revealError, setRevealError] = useState("");
  const [revealing, setRevealing] = useState(false);

  // clear ID when visitor change
  useEffect(() => {
    setRevealed(null);
    setRevealError("");
  }, [numId]);

  // auto hide after 30 sec
  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(() => setRevealed(null), 30000);
    return () => clearTimeout(t);
  }, [revealed]);

  async function handleReveal() {
    setRevealing(true);
    setRevealError("");
    const res = await revealVerificationId(numId);
    setRevealing(false);
    if (res.ok) {
      setRevealed({
        type: res.data.validIDType,
        number: res.data.validIDNumber,
      });
    } else {
      setRevealError(res.error);
    }
  }

  const visitor = visitors.find((v) => Number(v.visitorID) === numId);
  const visitorVisits = appointments.filter(
    (a) => Number(a.visitorID) === numId
  );

  const accountStatusLabel =
    visitor?.accountStatus === "Inactive"
      ? "Inactive"
      : visitor?.verificationStatus || "Pending";

  if (loading && !visitor) {
    return <DetailSkeleton rowsPerCard={4} />;
  }

  if (error && !visitor) {
    return (
      <div className="e-page">
        <Link to="/employee/visitors" className="e-back-link">
          <ArrowLeft size={15} /> Back to Visitor Management
        </Link>
        <div className="e-alert-box is-danger">{error}</div>
      </div>
    );
  }

  if (!visitor) {
    return (
      <div className="e-page">
        <Link to="/employee/visitors" className="e-back-link">
          <ArrowLeft size={15} /> Back to Visitor Management
        </Link>
        <div className="e-alert-box is-danger">Visitor record not found.</div>
      </div>
    );
  }

  return (
    <div className="e-page">
      <Link to="/employee/visitors" className="e-back-link">
        <ArrowLeft size={15} /> Back to Visitor Management
      </Link>

      <div className="e-head-row">
        <div>
          <h1>{visitor.fullName}</h1>
          <p className="e-soft">
            Visitor ID #{visitor.visitorID} • User ID #{visitor.userID}
          </p>
        </div>
        <div className="e-head-actions">
          <Link
            to={`/employee/visitors/${visitor.visitorID}/edit`}
            className="e-btn e-btn-primary"
          >
            <Pencil size={15} />
            <span>Edit Visitor</span>
          </Link>
        </div>
      </div>

      {noticeMsg && (
        <div className="e-alert-box" role="status" style={{ marginBottom: 16 }}>
          {noticeMsg}
        </div>
      )}

      <div className="e-detail-grid" style={{ marginBottom: 20 }}>
        <section className="e-card">
          <h2>Profile & Contact Info</h2>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <div className="e-photo-box" aria-hidden="true">
              <User size={24} />
              <span>Visitor Photo</span>
            </div>
            <dl className="e-dl" style={{ flex: 1 }}>
              <div className="e-dl-row">
                <dt>Full Name</dt>
                <dd>{visitor.fullName}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Contact Number</dt>
                <dd>{visitor.contactNumber || "—"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Relationship to Prisoner</dt>
                <dd>{visitor.relationshipToPrisoner || "—"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Registered At</dt>
                <dd>
                  {visitor.createdAt
                    ? new Date(visitor.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="e-card">
          <h2>Verification & Status</h2>
          <dl className="e-dl">
            <div className="e-dl-row">
              <dt>Account Status</dt>
              <dd>{accountStatusLabel}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Verification Status</dt>
              <dd>{visitor.verificationStatus}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Submitted ID Type</dt>
              <dd>{visitor.validIDType || "—"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>ID Number</dt>
              <dd>
                {revealed ? (
                  <>
                    <strong>{revealed.number}</strong>{" "}
                    <button
                      type="button"
                      className="e-btn e-btn-outline"
                      onClick={() => setRevealed(null)}
                    >
                      <EyeOff size={14} /> <span>Hide</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="e-btn e-btn-outline"
                    onClick={handleReveal}
                    disabled={revealing}
                  >
                    <Eye size={14} />
                    <span>
                      {revealing ? "Decrypting..." : "Verify & Decrypt ID"}
                    </span>
                  </button>
                )}
              </dd>
            </div>
            <div className="e-dl-row">
              <dt>Prisoner List & Appointment Access</dt>
              <dd>
                {visitor.canBookAppointments
                  ? "Allowed (Verified visitor)"
                  : "Restricted until Verified"}
              </dd>
            </div>
          </dl>

          {revealError && (
            <div className="e-alert-box is-danger" role="alert">
              {revealError}{" "}
              <Link to={`/employee/visitors/${visitor.visitorID}/edit`}>
                Edit visitor to re-enter the ID
              </Link>
            </div>
          )}
        </section>
      </div>

      <section>
        <div className="e-head-row">
          <h2>Visits History ({visitorVisits.length})</h2>
          <Link to="/employee/visitation" className="e-btn e-btn-outline">
            Open Visitation Management
          </Link>
        </div>

        <div className="e-table-wrap">
          <table className="e-table">
            <thead>
              <tr>
                <th>Appointment</th>
                <th>Prisoner</th>
                <th>Date & Time</th>
                <th>Purpose</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {visitorVisits.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24 }}>
                    No visitation appointments recorded for this visitor yet.
                  </td>
                </tr>
              ) : (
                visitorVisits.map((appt) => {
                  const p = prisoners.find(
                    (item) => Number(item.prisonerID) === Number(appt.prisonerID)
                  );
                  return (
                    <tr key={appt.appointmentID}>
                      <td>#{appt.appointmentID}</td>
                      <td>
                        {p
                          ? `${p.displayId || formatDisplayId("P", p.prisonerID)} — ${p.firstName} ${p.lastName}`
                          : formatDisplayId("P", appt.prisonerID)}
                      </td>
                      <td>
                        {appt.appointmentDate} ({appt.startTime}–{appt.endTime})
                      </td>
                      <td>{appt.purpose || "—"}</td>
                      <td>{appt.status}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
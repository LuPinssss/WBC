import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useVisitors } from "../../data/VisitorContext";
import { FormSkeleton } from "../../components/Skeleton";

export default function VisitorForm() {
  const { id } = useParams();
  const numId = Number(id);
  const navigate = useNavigate();
  const { visitors, loading, error: visitorsError, updateVisitor } = useVisitors();

  const existing = visitors.find((v) => Number(v.visitorID) === numId);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [relationshipToPrisoner, setRelationshipToPrisoner] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!existing) return;
    setFirstName(existing.firstName || "");
    setLastName(existing.lastName || "");
    setContactNumber(existing.contactNumber || "");
    setRelationshipToPrisoner(existing.relationshipToPrisoner || "");
  }, [existing]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const fn = firstName.trim();
    const ln = lastName.trim();
    const cn = contactNumber.trim();
    if (fn.length < 2 || ln.length < 2) {
      setError("First name and last name must each contain at least 2 characters.");
      return;
    }
    if (!/^[0-9+\-()\s]{7,20}$/.test(cn)) {
      setError("Please enter a valid contact number (7 to 20 digits/characters).");
      return;
    }

    setSubmitting(true);
    const res = await updateVisitor(numId, {
      firstName: fn,
      lastName: ln,
      contactNumber: cn,
      relationshipToPrisoner: relationshipToPrisoner.trim(),
    });
    setSubmitting(false);

    if (res.ok) {
      navigate(`/employee/visitors/${numId}`, {
        state: { notice: "Visitor information successfully updated." },
      });
    } else {
      setError(res.error);
    }
  }

  if (loading && !existing) {
    return <FormSkeleton cards={1} fieldsPerCard={4} />;
  }

  if (visitorsError && !existing) {
    return (
      <div className="e-page">
        <Link to="/employee/visitors" className="e-back-link">
          <ArrowLeft size={15} /> Back to Visitor Management
        </Link>
        <div className="e-alert-box is-danger">{visitorsError}</div>
      </div>
    );
  }

  if (!existing) {
    return (
      <div className="e-page">
        <Link to="/employee/visitors" className="e-back-link">
          <ArrowLeft size={15} /> Back to Visitor Management
        </Link>
        <div className="e-alert-box is-danger">Visitor not found.</div>
      </div>
    );
  }

  return (
    <div className="e-page">
      <Link to={`/employee/visitors/${numId}`} className="e-back-link">
        <ArrowLeft size={15} /> Back to Visitor Details
      </Link>

      <div className="e-head-row">
        <div>
          <h1>Edit Visitor #{numId}</h1>
          <p className="e-soft">
            Update visitor contact details and relationship to prisoner.
          </p>
        </div>
      </div>

      {error && (
        <div className="e-alert-box is-danger" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <form className="e-card" onSubmit={handleSubmit}>
        <div className="e-form-grid">
          <label className="e-field">
            <span>
              First Name <span className="e-req">*</span>
            </span>
            <input
              type="text"
              className="e-input"
              required
              minLength={2}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </label>

          <label className="e-field">
            <span>
              Last Name <span className="e-req">*</span>
            </span>
            <input
              type="text"
              className="e-input"
              required
              minLength={2}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </label>

          <label className="e-field">
            <span>
              Contact Number <span className="e-req">*</span>
            </span>
            <input
              type="text"
              className="e-input"
              required
              minLength={7}
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
            />
          </label>

          <label className="e-field">
            <span>Relationship to Prisoner</span>
            <input
              type="text"
              className="e-input"
              value={relationshipToPrisoner}
              onChange={(e) => setRelationshipToPrisoner(e.target.value)}
            />
          </label>
        </div>

        <div className="e-head-actions" style={{ marginTop: 20 }}>
          <button
            type="submit"
            className="e-btn e-btn-primary"
            disabled={submitting}
          >
            {submitting ? "Saving..." : "Save changes"}
          </button>
          <Link to={`/employee/visitors/${numId}`} className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
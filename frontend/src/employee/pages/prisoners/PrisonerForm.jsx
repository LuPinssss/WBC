import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import { usePrisoners, getNextCaseNumber } from "../../data/PrisonerContext";
import { CASE_OFFENSES } from "../../data/samplePrisoners";

const EMPTY_FORM = {
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  gender: "Male",
  address: "",
  admissionDate: new Date().toISOString().slice(0, 10),
  status: "Active",
  caseNumber: "",
  offense: "",
  customOffense: "",
  court: "",
  sentenceYears: "",
  classification: "Medium",
  separationFlag: false,
  separationNote: "",
};

export default function PrisonerForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { prisoners, addPrisoner, updatePrisoner } = usePrisoners();

  const existing = isEdit ? prisoners.find((p) => p.id === id) : null;

  const [form, setForm] = useState(() => {
    if (!existing) return EMPTY_FORM;
    const isPreset = CASE_OFFENSES.includes(existing.offense);
    return {
      ...EMPTY_FORM,
      ...existing,
      offense: isPreset ? existing.offense : "__other__",
      customOffense: isPreset ? "" : existing.offense,
      sentenceYears: String(existing.sentenceYears ?? ""),
    };
  });
  const [errors, setErrors] = useState({});

  if (isEdit && !existing) {
    return (
      <div className="e-page">
        <p className="e-empty">Prisoner record "{id}" was not found.</p>
        <Link to="/employee/prisoners" className="e-back-link">
          <ArrowLeft size={16} /> Back to Prisoner List
        </Link>
      </div>
    );
  }

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  }

  function handleOffenseChange(selectedOffense) {
    setForm((prev) => ({
      ...prev,
      offense: selectedOffense,
      caseNumber:
        !isEdit && selectedOffense
          ? prev.caseNumber || getNextCaseNumber(prisoners)
          : prev.caseNumber,
    }));
    if (errors.offense) {
      setErrors((prev) => ({ ...prev, offense: "" }));
    }
  }

  function validate() {
    const nextErrors = {};
    if (!form.firstName.trim()) nextErrors.firstName = "First name is required.";
    if (!form.lastName.trim()) nextErrors.lastName = "Last name is required.";
    if (!form.dateOfBirth) nextErrors.dateOfBirth = "Date of birth is required.";
    if (!form.gender) nextErrors.gender = "Gender is required.";
    if (!form.admissionDate)
      nextErrors.admissionDate = "Admission date is required.";

    const resolvedOffense =
      form.offense === "__other__" ? form.customOffense.trim() : form.offense;
    if (!resolvedOffense) {
      nextErrors.offense = "Please select or specify an offense.";
    }

    const years = Number(form.sentenceYears);
    if (form.sentenceYears === "" || Number.isNaN(years) || years < 0) {
      nextErrors.sentenceYears =
        "Enter a valid sentence duration (0 or more years).";
    }

    if (form.separationFlag && !form.separationNote.trim()) {
      nextErrors.separationNote =
        "Specify the separation conflict reason when flagged.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!validate()) return;

    const resolvedOffense =
      form.offense === "__other__" ? form.customOffense.trim() : form.offense;

    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      dateOfBirth: form.dateOfBirth,
      gender: form.gender,
      address: form.address.trim(),
      admissionDate: form.admissionDate,
      status: form.status,
      caseNumber: form.caseNumber || getNextCaseNumber(prisoners),
      offense: resolvedOffense,
      court: form.court.trim(),
      sentenceYears: Number(form.sentenceYears),
      classification: form.classification,
      separationFlag: form.separationFlag,
      separationNote: form.separationFlag ? form.separationNote.trim() : "",
    };

    if (isEdit) {
      updatePrisoner(existing.id, payload);
      navigate(`/employee/prisoners/${existing.id}`);
    } else {
      const created = addPrisoner(payload);
      navigate(`/employee/prisoners/${created.id}`);
    }
  }

  return (
    <div className="e-page">
      <Link to="/employee/prisoners" className="e-back-link">
        <ArrowLeft size={16} /> Back to Prisoner List
      </Link>

      <div className="e-head-row">
        <div>
          <h1>
            {isEdit ? `Edit Prisoner (${existing.id})` : "Admit New Prisoner"}
          </h1>
          <p>
            Fields marked with <span className="e-req">*</span> are mandatory
            before saving the custody record.
          </p>
        </div>
      </div>

      <form className="e-form-stack" onSubmit={handleSubmit} noValidate>
        {/* Section 1: Personal Information */}
        <section className="e-card">
          <h2>1. Personal Information</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="firstName">
                First Name <span className="e-req">*</span>
              </label>
              <input
                id="firstName"
                className={`e-input ${errors.firstName ? "has-err" : ""}`}
                value={form.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
              />
              {errors.firstName && (
                <span className="e-field-err">{errors.firstName}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="lastName">
                Last Name <span className="e-req">*</span>
              </label>
              <input
                id="lastName"
                className={`e-input ${errors.lastName ? "has-err" : ""}`}
                value={form.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
              />
              {errors.lastName && (
                <span className="e-field-err">{errors.lastName}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="dateOfBirth">
                Date of Birth <span className="e-req">*</span>
              </label>
              <input
                id="dateOfBirth"
                type="date"
                className={`e-input ${errors.dateOfBirth ? "has-err" : ""}`}
                value={form.dateOfBirth}
                onChange={(e) => setField("dateOfBirth", e.target.value)}
              />
              {errors.dateOfBirth && (
                <span className="e-field-err">{errors.dateOfBirth}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="gender">
                Gender <span className="e-req">*</span>
              </label>
              <select
                id="gender"
                className="e-select"
                value={form.gender}
                onChange={(e) => setField("gender", e.target.value)}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>

            <div className="e-field is-full">
              <label htmlFor="address">Home Address (Optional)</label>
              <input
                id="address"
                className="e-input"
                placeholder="City, Province / Street address"
                value={form.address}
                onChange={(e) => setField("address", e.target.value)}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Custody & Admission Information */}
        <section className="e-card">
          <h2>2. Custody & Admission Information</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="admissionDate">
                Admission Date <span className="e-req">*</span>
              </label>
              <input
                id="admissionDate"
                type="date"
                className={`e-input ${errors.admissionDate ? "has-err" : ""}`}
                value={form.admissionDate}
                onChange={(e) => setField("admissionDate", e.target.value)}
              />
              {errors.admissionDate && (
                <span className="e-field-err">{errors.admissionDate}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="status">
                Custody Status <span className="e-req">*</span>
              </label>
              <select
                id="status"
                className="e-select"
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
              >
                <option value="Active">Active</option>
                <option value="Isolation">Isolation</option>
                <option value="Medical">Medical</option>
                <option value="Released">Released</option>
              </select>
            </div>
          </div>
        </section>

        {/* Section 3: Legal & Case Information */}
        <section className="e-card">
          <h2>3. Legal & Case Information</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="offense">
                Primary Offense <span className="e-req">*</span>
              </label>
              <select
                id="offense"
                className={`e-select ${errors.offense ? "has-err" : ""}`}
                value={form.offense}
                onChange={(e) => handleOffenseChange(e.target.value)}
              >
                <option value="">Select offense...</option>
                {CASE_OFFENSES.map((off) => (
                  <option key={off} value={off}>
                    {off}
                  </option>
                ))}
                <option value="__other__">Other (Specify)</option>
              </select>
              {errors.offense && (
                <span className="e-field-err">{errors.offense}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="caseNumber">Case Number</label>
              <input
                id="caseNumber"
                className="e-input"
                value={form.caseNumber}
                placeholder="Auto-generated upon selecting offense"
                readOnly
              />
            </div>

            {form.offense === "__other__" && (
              <div className="e-field is-full">
                <label htmlFor="customOffense">
                  Specify Offense <span className="e-req">*</span>
                </label>
                <input
                  id="customOffense"
                  className={`e-input ${errors.offense ? "has-err" : ""}`}
                  placeholder="Enter offense charge"
                  value={form.customOffense}
                  onChange={(e) => setField("customOffense", e.target.value)}
                />
              </div>
            )}

            <div className="e-field">
              <label htmlFor="sentenceYears">
                Sentence (Years) <span className="e-req">*</span>
              </label>
              <input
                id="sentenceYears"
                type="number"
                min="0"
                className={`e-input ${errors.sentenceYears ? "has-err" : ""}`}
                value={form.sentenceYears}
                onChange={(e) => setField("sentenceYears", e.target.value)}
              />
              {errors.sentenceYears && (
                <span className="e-field-err">{errors.sentenceYears}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="court">Sentencing Court (Optional)</label>
              <input
                id="court"
                placeholder="e.g. Regional Trial Court Br. 12"
                className="e-input"
                value={form.court}
                onChange={(e) => setField("court", e.target.value)}
              />
            </div>
          </div>
        </section>

        {/* Section 4: Security Classification & Separation */}
        <section className="e-card">
          <h2>4. Security Classification & Separation</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="classification">
                Security Classification <span className="e-req">*</span>
              </label>
              <select
                id="classification"
                className="e-select"
                value={form.classification}
                onChange={(e) => setField("classification", e.target.value)}
              >
                <option value="Minimum">Minimum Security</option>
                <option value="Medium">Medium Security</option>
                <option value="Maximum">Maximum Security</option>
              </select>
            </div>

            <div className="e-field" style={{ justifyContent: "center" }}>
              <label className="e-check-row">
                <input
                  type="checkbox"
                  checked={form.separationFlag}
                  onChange={(e) => setField("separationFlag", e.target.checked)}
                />
                Flag for Separation Restriction
              </label>
            </div>

            {form.separationFlag && (
              <div className="e-field is-full">
                <label htmlFor="separationNote">
                  Separation Restriction Note <span className="e-req">*</span>
                </label>
                <textarea
                  id="separationNote"
                  rows={3}
                  placeholder="Describe rival inmates, gang conflicts, or co-defendants..."
                  className={`e-textarea ${errors.separationNote ? "has-err" : ""}`}
                  value={form.separationNote}
                  onChange={(e) => setField("separationNote", e.target.value)}
                />
                {errors.separationNote && (
                  <span className="e-field-err">{errors.separationNote}</span>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Form Submit Bar */}
        <div className="e-head-actions">
          <button type="submit" className="e-btn e-btn-primary">
            <Save size={17} />
            {isEdit ? "Save Changes" : "Confirm & Admit Prisoner"}
          </button>
          <Link to="/employee/prisoners" className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save, Search } from "lucide-react";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";
import {
  CASE_OFFENSES,
  OFFENSE_CLASSIFICATION_MAP,
} from "../../data/samplePrisoners";

const STATUS_OPTIONS = ["Active", "Inactive", "Isolation", "Medical"];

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
};

function getAgeInYears(dobString) {
  if (!dobString) return -1;
  const parts = String(dobString).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return -1;
  const [year, month, day] = parts;
  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }
  return age;
}

function normalizeUiClassification(level) {
  if (level === "High" || level === "Maximum") return "Maximum";
  if (level === "Minimum") return "Minimum";
  return "Medium";
}

export default function PrisonerForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { prisoners, sentences, addPrisoner, updatePrisoner } = usePrisoners();

  const existing = isEdit
    ? prisoners.find(
        (p) =>
          String(p.id) === String(id) ||
          String(p.prisonerID) === String(id) ||
          p.displayId === id
      )
    : null;

  const [form, setForm] = useState(() => {
    if (!existing) return EMPTY_FORM;
    const isPreset = CASE_OFFENSES.includes(existing.offense);
    return {
      ...EMPTY_FORM,
      ...existing,
      status: STATUS_OPTIONS.includes(existing.status) ? existing.status : "Active",
      caseNumber:
        existing.caseNumber && existing.caseNumber !== "—"
          ? existing.caseNumber
          : "",
      offense: isPreset ? existing.offense : existing.offense ? "__other__" : "",
      customOffense: isPreset ? "" : existing.offense || "",
      sentenceYears:
        existing.sentenceYears && Number(existing.sentenceYears) > 0
          ? String(existing.sentenceYears)
          : "",
      classification: normalizeUiClassification(
        existing.classification ?? existing.securityClassification
      ),
    };
  });

  const [offenseSearch, setOffenseSearch] = useState(() =>
    existing ? existing.offense || "" : ""
  );
  const [showOffenseDropdown, setShowOffenseDropdown] = useState(false);
  const [errors, setErrors] = useState({});
  const [bannerError, setBannerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const matchingOffenses = useMemo(() => {
    const q = offenseSearch.trim().toLowerCase();
    if (!q) return CASE_OFFENSES;
    return CASE_OFFENSES.filter(
      (off) =>
        off.toLowerCase().includes(q) ||
        (OFFENSE_CLASSIFICATION_MAP[off] || "").toLowerCase().includes(q)
    );
  }, [offenseSearch]);

  const duplicateCaseWarning = useMemo(() => {
    const normalized = form.caseNumber.trim().toLowerCase();
    if (!normalized) return "";
    const currentId = existing ? Number(existing.id) : null;

    const matchingSentence = (sentences || []).find(
      (s) =>
        String(s.caseNumber || "").trim().toLowerCase() === normalized &&
        Number(s.prisonerID) !== currentId
    );
    if (matchingSentence) {
      const owner = prisoners.find(
        (p) => Number(p.id) === Number(matchingSentence.prisonerID)
      );
      const ownerLabel = owner
        ? `${owner.firstName} ${owner.lastName} (${owner.displayId || owner.id})`
        : formatDisplayId("P", matchingSentence.prisonerID);
      return `Warning: Case/docket number "${form.caseNumber.trim()}" is already assigned to ${ownerLabel}.`;
    }

    const matchingPrisoner = prisoners.find(
      (p) =>
        String(p.caseNumber || "").trim().toLowerCase() === normalized &&
        Number(p.id) !== currentId
    );
    if (matchingPrisoner) {
      return `Warning: Case/docket number "${form.caseNumber.trim()}" is already assigned to ${matchingPrisoner.firstName} ${matchingPrisoner.lastName} (${matchingPrisoner.displayId || matchingPrisoner.id}).`;
    }

    return "";
  }, [form.caseNumber, existing, prisoners, sentences]);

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
    setBannerError("");
  }

  function selectOffense(selectedOffense) {
    const mappedClass = OFFENSE_CLASSIFICATION_MAP[selectedOffense];
    setForm((prev) => ({
      ...prev,
      offense: selectedOffense,
      classification: mappedClass
        ? normalizeUiClassification(mappedClass)
        : prev.classification,
    }));
    setOffenseSearch(
      selectedOffense === "__other__" ? "Other (Specify)" : selectedOffense
    );
    setShowOffenseDropdown(false);
    if (errors.offense) {
      setErrors((prev) => ({ ...prev, offense: "" }));
    }
  }

  function validate() {
    const nextErrors = {};
    if (!form.firstName.trim()) nextErrors.firstName = "First name is required.";
    if (!form.lastName.trim()) nextErrors.lastName = "Last name is required.";
    if (!form.dateOfBirth) {
      nextErrors.dateOfBirth = "Date of birth is required.";
    } else if (getAgeInYears(form.dateOfBirth) < 18) {
      nextErrors.dateOfBirth = "Prisoner must be at least 18 years old.";
    }
    if (!form.gender) nextErrors.gender = "Gender is required.";
    if (!form.admissionDate) {
      nextErrors.admissionDate = "Admission date is required.";
    }

    if (!isEdit && !form.caseNumber.trim()) {
      nextErrors.caseNumber = "Case / docket number is required.";
    } else if (duplicateCaseWarning) {
      nextErrors.caseNumber =
        "Cannot save: this case / docket number is already in use by another prisoner.";
    }

    const resolvedOffense =
      form.offense === "__other__" ? form.customOffense.trim() : form.offense;
    if (!resolvedOffense) {
      nextErrors.offense = "Please search and select an offense from the list.";
    }

    const years = Number(form.sentenceYears);
    if (form.sentenceYears === "" || Number.isNaN(years) || years <= 0) {
      nextErrors.sentenceYears =
        "Sentence duration must be greater than 0 (e.g., 0.1 for ~1 month).";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validate() || duplicateCaseWarning) return;

    const resolvedOffense =
      form.offense === "__other__" ? form.customOffense.trim() : form.offense;

    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      dateOfBirth: form.dateOfBirth,
      gender: form.gender,
      address: form.address.trim(),
      admissionDate: form.admissionDate,
      legalStatus: existing?.legalStatus || "Detained",
      prisonerCategory: resolvedOffense,
      status: form.status,
      caseNumber: form.caseNumber.trim(),
      offense: resolvedOffense,
      court: form.court.trim(),
      sentenceYears: Number(form.sentenceYears),
      classification: form.classification,
    };

    setSubmitting(true);
    if (isEdit) {
      const res = await updatePrisoner(existing.id, payload);
      setSubmitting(false);
      if (!res?.ok) {
        setBannerError(res?.error || "Failed to update prisoner.");
        return;
      }
      navigate(`/employee/prisoners/${existing.id}`);
    } else {
      const created = await addPrisoner(payload);
      setSubmitting(false);
      if (!created?.ok) {
        setBannerError(created?.error || "Failed to admit prisoner.");
        return;
      }
      const nextId = created.id || "";
      navigate(nextId ? `/employee/prisoners/${nextId}` : "/employee/prisoners");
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
            {isEdit
              ? `Edit Prisoner (${existing.displayId || existing.id})`
              : "Admit New Prisoner"}
          </h1>
          <p>
            Fields marked with <span className="e-req">*</span> are mandatory
            before saving the custody record.
          </p>
        </div>
      </div>

      {bannerError && (
        <div className="e-alert-box is-danger" role="alert">
          {bannerError}
        </div>
      )}

      <form className="e-form-stack" onSubmit={handleSubmit} noValidate>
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
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="e-card">
          <h2>3. Legal & Case Information</h2>
          <div className="e-form-grid">
            <div className="e-field e-combo-wrap">
              <label htmlFor="offenseSearchInput">
                Primary Offense (Search & Select) <span className="e-req">*</span>
              </label>
              <div className="e-search-box" style={{ minWidth: 0 }}>
                <Search size={16} aria-hidden="true" />
                <input
                  id="offenseSearchInput"
                  type="text"
                  autoComplete="off"
                  className={`e-input ${errors.offense ? "has-err" : ""}`}
                  placeholder="Type to search offense..."
                  value={offenseSearch}
                  onFocus={() => setShowOffenseDropdown(true)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOffenseSearch(val);
                    setShowOffenseDropdown(true);
                    if (form.offense && form.offense !== val) {
                      setForm((prev) => ({ ...prev, offense: "" }));
                    }
                  }}
                />
              </div>

              {showOffenseDropdown && (
                <div
                  className="e-combo-menu"
                  role="listbox"
                  aria-label="Matching Offenses"
                >
                  {matchingOffenses.map((off) => {
                    const level = OFFENSE_CLASSIFICATION_MAP[off];
                    return (
                      <button
                        type="button"
                        key={off}
                        className={`e-combo-item ${
                          form.offense === off ? "is-selected" : ""
                        }`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectOffense(off);
                        }}
                      >
                        <span style={{ fontWeight: 500 }}>{off}</span>
                        <span className="e-soft" style={{ fontSize: "12px" }}>
                          {level} Security
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`e-combo-item ${
                      form.offense === "__other__" ? "is-selected" : ""
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOffense("__other__");
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>
                      Other (Specify custom offense)
                    </span>
                    <span className="e-soft" style={{ fontSize: "12px" }}>
                      Manual
                    </span>
                  </button>
                </div>
              )}

              {errors.offense && (
                <span className="e-field-err">{errors.offense}</span>
              )}
            </div>

            <div className="e-field">
              <label htmlFor="caseNumber">
                Case / Docket Number{" "}
                {!isEdit && <span className="e-req">*</span>}
              </label>
              <input
                id="caseNumber"
                className={`e-input ${errors.caseNumber ? "has-err" : ""}`}
                value={form.caseNumber}
                placeholder="e.g. CR-2026-0001"
                onChange={(e) => setField("caseNumber", e.target.value)}
              />
              {errors.caseNumber && (
                <span className="e-field-err">{errors.caseNumber}</span>
              )}
              {!errors.caseNumber && duplicateCaseWarning && (
                <span className="e-field-err" style={{ color: "#8A4300" }}>
                  {duplicateCaseWarning}
                </span>
              )}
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
                min="0.01"
                step="0.01"
                placeholder="e.g. 1 or 0.1"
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

        <section className="e-card">
          <h2>4. Security Classification</h2>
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
                <option value="Maximum">Maximum / High Security</option>
              </select>
            </div>
          </div>
        </section>

        <div className="e-head-actions">
          <button type="submit" className="e-btn e-btn-primary" disabled={submitting}>
            <Save size={17} />
            {submitting
              ? "Saving..."
              : isEdit
              ? "Save Changes"
              : "Confirm & Admit Prisoner"}
          </button>
          <Link to="/employee/prisoners" className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
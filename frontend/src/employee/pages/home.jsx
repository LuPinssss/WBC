import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { usePrisoners } from "../data/PrisonerContext";

const QUICK_OPTIONS = [
  { title: "Add new prisoner",         text: "Register an admission and set the security classification.", to: "/employee/prisoners/new" },
  { title: "Assign prisoner to cell",  text: "Find an eligible cell and check separation conflicts.",       to: "/employee/assignments" },
  { title: "Log separation restriction", text: "Record who must be kept apart, and why.",                   to: "/employee/restrictions" },
  { title: "Review visitation requests", text: "Approve or reject pending appointment requests.",           to: "/employee/visitation" },
  { title: "Register visitor",         text: "Create and verify a visitor account.",                        to: "/employee/visitors" },
  { title: "Check cell occupancy",     text: "See which cells have space.",                                 to: "/employee/cells" },
];

function formatDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function Home() {
  const { prisoners } = usePrisoners();

  const inCustody = prisoners.filter((p) => p.status !== "Released");
  const awaitingCell = inCustody.filter((p) => !p.currentCell);
  const flagged = inCustody.filter((p) => p.separationFlag);
  const recent = [...prisoners]
    .sort((a, b) => b.admissionDate.localeCompare(a.admissionDate))
    .slice(0, 5);

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  const summary = [
    { label: "Prisoners in custody",        value: inCustody.length,    note: `${awaitingCell.length} awaiting a cell` },
    { label: "Available cell spaces",       value: "—",                 note: "Shown once Cell Management is built" },
    { label: "Active separation restrictions", value: flagged.length,   note: "Prisoners flagged for separation" },
    { label: "Pending visitation requests", value: "—",                 note: "Shown once Visitation is built" },
  ];

  return (
    <div className="e-page">
      <header className="e-page-head">
        <h1>Home</h1>
        <p>{today}</p>
      </header>

      <section className="e-summary" aria-label="Facility summary">
        {summary.map((s) => (
          <div className="e-stat" key={s.label}>
            <div className="e-stat-value">{s.value}</div>
            <div className="e-stat-label">{s.label}</div>
            <div className="e-stat-note">{s.note}</div>
          </div>
        ))}
      </section>

      <div className="e-home-grid">
        <section aria-labelledby="quick-title">
          <h2 id="quick-title">Quick options</h2>
          <div className="e-actions">
            {QUICK_OPTIONS.map((a) => (
              <Link className="e-action" to={a.to} key={a.title}>
                <span className="e-action-title">
                  {a.title}
                  <ArrowUpRight size={18} aria-hidden="true" />
                </span>
                <span className="e-action-text">{a.text}</span>
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="today-title">
          <h2 id="today-title">Today's snapshot</h2>

          <h3>Recently admitted</h3>
          <ul className="e-list">
            {recent.map((p) => (
              <li key={p.id}>
                <Link className="e-row" to={`/employee/prisoners/${p.id}`}>
                  <span>{p.firstName} {p.lastName}</span>
                  <span className="e-soft">{formatDate(p.admissionDate)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <h3>Needs attention</h3>
          {flagged.length === 0 ? (
            <p className="e-empty">No prisoners are flagged for separation.</p>
          ) : (
            <ul className="e-list">
              {flagged.slice(0, 4).map((p) => (
                <li key={p.id}>
                  <Link className="e-row" to={`/employee/prisoners/${p.id}`}>
                    <span>{p.firstName} {p.lastName}</span>
                    <span className="e-badge-warn">Separation flag</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="e-empty">No visitation requests yet. They will appear here once Visitation Management is built.</p>
        </section>
      </div>
    </div>
  );
}
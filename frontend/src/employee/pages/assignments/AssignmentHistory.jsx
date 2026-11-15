import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";

export default function AssignmentHistory() {
  const { prisoners, assignments, cellHistory } = usePrisoners();
  const [selectedPrisonerId, setSelectedPrisonerId] = useState("ALL");
  const [search, setSearch] = useState("");

  const allTimelineRows = useMemo(() => {
    const rows = [];
    Object.entries(cellHistory).forEach(([pid, entries]) => {
      if (selectedPrisonerId !== "ALL" && pid !== selectedPrisonerId) return;
      const p = prisoners.find((item) => item.id === pid);
      const name = p ? `${p.firstName} ${p.lastName}` : pid;
      entries.forEach((entry) => {
        rows.push({
          ...entry,
          prisonerId: pid,
          prisonerName: name,
        });
      });
    });

    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (!q) return true;
        return (
          r.prisonerId.toLowerCase().includes(q) ||
          r.prisonerName.toLowerCase().includes(q) ||
          r.cell.toLowerCase().includes(q) ||
          r.action.toLowerCase().includes(q)
        );
      })
      .reverse();
  }, [cellHistory, prisoners, selectedPrisonerId, search]);

  return (
    <div className="e-page">
      <Link to="/employee/assignments" className="e-back-link">
        <ArrowLeft size={15} /> Back to Cell Assignments
      </Link>

      <div className="e-head-row">
        <div>
          <h1>Assignment & Housing History</h1>
          <p>
            Complete audit trail of cell placements, transfers, maintenance relocations, and approval decisions.
          </p>
        </div>
      </div>

      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={15} />
          <input
            type="search"
            className="e-input"
            placeholder="Search by prisoner, cell, or action..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter history by prisoner"
          value={selectedPrisonerId}
          onChange={(e) => setSelectedPrisonerId(e.target.value)}
        >
          <option value="ALL">All Prisoners ({prisoners.length})</option>
          {prisoners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id} — {p.firstName} {p.lastName}
            </option>
          ))}
        </select>
      </div>

      <h2>Housing Movement Log ({allTimelineRows.length})</h2>
      <div className="e-table-wrap" style={{ marginBottom: 20 }}>
        <table className="e-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Prisoner</th>
              <th>Cell / Location</th>
              <th>Action & Reason</th>
              <th>Recorded By</th>
            </tr>
          </thead>
          <tbody>
            {allTimelineRows.map((row) => (
              <tr key={row.id}>
                <td>{row.date}</td>
                <td>
                  <Link
                    to={`/employee/prisoners/${row.prisonerId}`}
                    style={{ fontWeight: 600, color: "inherit", textDecoration: "none" }}
                  >
                    {row.prisonerName}
                  </Link>{" "}
                  <span className="e-soft">({row.prisonerId})</span>
                </td>
                <td>
                  <strong>{row.cell}</strong>
                </td>
                <td>{row.action}</td>
                <td>{row.officer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Assignment Requests & Decisions ({assignments.length})</h2>
      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Prisoner</th>
              <th>Type</th>
              <th>Destination</th>
              <th>Status</th>
              <th>Decided By</th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((a) => (
              <tr key={a.id}>
                <td>
                  <strong>{a.id}</strong>
                </td>
                <td>{a.prisonerId}</td>
                <td>{a.type}</td>
                <td>{a.toCellId}</td>
                <td>{a.status}</td>
                <td>{a.decidedBy || "Awaiting Approver"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
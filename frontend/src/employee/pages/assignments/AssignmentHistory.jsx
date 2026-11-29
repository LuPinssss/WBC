import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";

export default function AssignmentHistory() {
  const { prisoners, assignments, cellHistory, currentOfficer } = usePrisoners();
  const [selectedPrisonerId, setSelectedPrisonerId] = useState("ALL");
  const [search, setSearch] = useState("");

  const allTimelineRows = useMemo(() => {
    const rows = [];
    Object.entries(cellHistory).forEach(([pid, entries]) => {
      const numPid = Number(pid);
      if (selectedPrisonerId !== "ALL" && numPid !== Number(selectedPrisonerId)) return;
      const p = prisoners.find(
        (item) => Number(item.id) === numPid || Number(item.prisonerID) === numPid
      );
      const name = p ? `${p.firstName} ${p.lastName}` : formatDisplayId("P", numPid);
      const code = p?.displayId || formatDisplayId("P", numPid);

      (entries || []).forEach((entry) => {
        rows.push({
          ...entry,
          prisonerId: numPid,
          prisonerCode: code,
          prisonerName: name,
        });
      });
    });

    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (!q) return true;
        return (
          String(r.prisonerCode).toLowerCase().includes(q) ||
          String(r.prisonerId).toLowerCase().includes(q) ||
          String(r.prisonerName).toLowerCase().includes(q) ||
          String(r.cell).toLowerCase().includes(q) ||
          String(r.action).toLowerCase().includes(q)
        );
      })
      .reverse();
  }, [cellHistory, prisoners, selectedPrisonerId, search]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      const numPid = Number(a.prisonerID);
      if (selectedPrisonerId !== "ALL" && numPid !== Number(selectedPrisonerId)) return false;
      if (!q) return true;
      const p = prisoners.find(
        (item) => Number(item.id) === numPid || Number(item.prisonerID) === numPid
      );
      const pLabel = p ? `${p.displayId || p.id} ${p.firstName} ${p.lastName}` : `p-${numPid}`;
      const cLabel = formatDisplayId("C", a.cellID);
      return `${pLabel} ${cLabel} ${a.remarks || ""} ${a.releasedAt ? "released" : "active"}`
        .toLowerCase()
        .includes(q);
    });
  }, [assignments, prisoners, selectedPrisonerId, search]);

  return (
    <div className="e-page">
      <Link to="/employee/assignments" className="e-back-link">
        <ArrowLeft size={15} /> Back to Cell Assignments
      </Link>

      <div className="e-head-row">
        <div>
          <h1>Assignment & Housing History</h1>
          <p>
            Audit trail of cell placements, transfers, maintenance relocations, and housing updates.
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
              {p.displayId || p.id} — {p.firstName} {p.lastName}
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
                  <span className="e-soft">({row.prisonerCode})</span>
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

      <h2>Assignment Records ({filteredAssignments.length})</h2>
      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Assignment ID</th>
              <th>Prisoner</th>
              <th>Type</th>
              <th>Destination</th>
              <th>Notes / Recommendation</th>
              <th>Status</th>
              <th>Recorded By</th>
            </tr>
          </thead>
          <tbody>
            {filteredAssignments.map((a) => {
              const p = prisoners.find(
                (item) =>
                  Number(item.id) === Number(a.prisonerID) ||
                  Number(item.prisonerID) === Number(a.prisonerID)
              );
              const isActive = !a.releasedAt;
              return (
                <tr key={a.id}>
                  <td>
                    <strong>{formatDisplayId("ASG", a.assignmentID, a.assignedAt)}</strong>
                  </td>
                  <td>
                    {p
                      ? `${p.displayId || p.id} — ${p.firstName} ${p.lastName}`
                      : formatDisplayId("P", a.prisonerID)}
                  </td>
                  <td>
                    {String(a.remarks || "").toLowerCase().includes("transfer")
                      ? "Transfer"
                      : "New"}
                  </td>
                  <td>{formatDisplayId("C", a.cellID)}</td>
                  <td>{a.remarks || "—"}</td>
                  <td>{isActive ? "Active" : "Released"}</td>
                  <td>{currentOfficer}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
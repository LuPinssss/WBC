import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, BrainCircuit, CheckCircle2, Database, History, RefreshCw, Sparkles, XCircle } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  ErrorState,
  LoadingSpinner,
  SearchBar,
  StatCard,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

// Super Admin access to the Gemini cell recommendation engine
// (GET /api/CellAssignments/recommendations, allowed for Super Admin, Administrator and Personnel).
// The API only sends Gemini an anonymised prisoner profile (classification, legal status, category,
// restriction count) plus the cells that already pass every hard safety rule, so Gemini can rank
// but never pick an unsafe cell. Without a Gemini key the rule-based ranking is used.

const SOURCE_LABELS = {
  Gemini: "Gemini AI",
  Cache: "Gemini AI (cached, 3 min)",
  RuleFallback: "Rule-based fallback",
};

function prisonerIdOf(p) {
  return p?.prisonerID ?? p?.prisonerId ?? p?.id;
}

function fullNameOf(p) {
  return p?.fullName || [p?.firstName, p?.lastName].filter(Boolean).join(" ") || `Prisoner #${prisonerIdOf(p)}`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

export default function CellAiRecommendations({ subView = "cells-ai", globalSearch = "", refreshSignal }) {
  const [prisoners, setPrisoners] = useState([]);
  const [cells, setCells] = useState([]);
  const [activeAssignments, setActiveAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState({ available: false, items: [], summary: null, message: "" });
  const [historyLoading, setHistoryLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(true);
  const [selectedId, setSelectedId] = useState(null);

  const [result, setResult] = useState(null);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState("");

  const [showAll, setShowAll] = useState(false);
  const resultsRef = useRef(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, cRes, aRes, sRes] = await Promise.allSettled([
        wbcApi.prisoners.getAll(),
        wbcApi.cells.getAll(),
        wbcApi.cellAssignments.getAll({ active: true }),
        wbcApi.cellAssignments.recommendationStatus(),
      ]);
      if (pRes.status === "rejected") throw pRes.reason;
      setPrisoners(unwrapList(pRes.value));
      setCells(cRes.status === "fulfilled" ? unwrapList(cRes.value) : []);
      setActiveAssignments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
      setStatus(sRes.status === "fulfilled" ? sRes.value : null);
    } catch (err) {
      setError(err.message || "Failed to load prisoners for AI recommendations.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await wbcApi.cellAssignments.recommendationHistory(50);
      setHistory({
        available: Boolean(res?.available),
        items: Array.isArray(res?.items) ? res.items : [],
        summary: res?.summary || null,
        message: res?.message || "",
      });
    } catch (err) {
      setHistory({ available: false, items: [], summary: null, message: err.message || "History unavailable." });
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    loadHistory();
  }, [loadData, loadHistory, refreshSignal]);

  const cellById = useMemo(() => {
    const map = new Map();
    cells.forEach((c) => map.set(Number(c.cellID ?? c.cellId), c));
    return map;
  }, [cells]);

  const activeByPrisoner = useMemo(() => {
    const map = new Map();
    activeAssignments
      .filter((a) => !a.releasedAt && !a.ReleasedAt)
      .forEach((a) => map.set(Number(a.prisonerID ?? a.prisonerId), a));
    return map;
  }, [activeAssignments]);

  const candidates = useMemo(() => {
    const term = `${search} ${globalSearch}`.trim().toLowerCase();
    return prisoners
      .filter((p) => String(p.status || "").toLowerCase() === "active")
      .filter((p) => !onlyUnassigned || !activeByPrisoner.has(Number(prisonerIdOf(p))))
      .filter((p) => {
        if (!term) return true;
        const hay = `${prisonerIdOf(p)} ${fullNameOf(p)} ${p.securityClassification || ""}`.toLowerCase();
        return term.split(/\s+/).every((t) => hay.includes(t));
      })
      .slice(0, 15);
  }, [prisoners, search, globalSearch, onlyUnassigned, activeByPrisoner]);

  const selectedPrisoner = useMemo(
    () => prisoners.find((p) => Number(prisonerIdOf(p)) === Number(selectedId)) || null,
    [prisoners, selectedId]
  );
  const selectedAssignment = selectedPrisoner ? activeByPrisoner.get(Number(selectedId)) : null;
  const selectedCell = selectedAssignment ? cellById.get(Number(selectedAssignment.cellID ?? selectedAssignment.cellId)) : null;

  const runRecommendation = async (prisonerId) => {
    setSelectedId(prisonerId);
    setResult(null);
    setRecError("");
    setNotice("");
    setRecLoading(true);
    setShowAll(false);
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    try {
      const res = await wbcApi.cellAssignments.recommendations(prisonerId);
      setResult(res);
      loadHistory();
    } catch (err) {
      setRecError(err.message || "Could not get recommendations for this prisoner.");
    } finally {
      setRecLoading(false);
    }
  };

  const recommendations = Array.isArray(result?.recommendations) ? result.recommendations : [];
  const recommendationId = result?.recommendationId || null;
  const TOP_COUNT = 10;
  const visibleRecommendations = showAll ? recommendations : recommendations.slice(0, TOP_COUNT);
  const maxScore = recommendations.reduce((m, r) => Math.max(m, Number(r.score) || 0), 0) || 100;

  const recordOutcome = async (outcome, chosenCellId = null, notes = "") => {
    if (!recommendationId) return;
    try {
      await wbcApi.cellAssignments.recordRecommendationOutcome({
        recommendationId,
        prisonerID: Number(selectedId),
        chosenCellID: chosenCellId != null ? Number(chosenCellId) : null,
        outcome,
        notes: notes || null,
      });
    } catch {
      // Outcome tracking is best effort (MongoDB may be offline); the assignment itself already succeeded.
    }
  };

  const handleConfirmAssign = async () => {
    if (!assignTarget || !selectedPrisoner) return;
    setSaving(true);
    setRecError("");
    try {
      const cellId = Number(assignTarget.cellId);
      const note = remarks.trim() || `Placed by Super Admin using ${SOURCE_LABELS[result?.source] || "AI"} recommendation`;
      if (selectedAssignment) {
        await wbcApi.cellAssignments.transfer({
          prisonerID: Number(selectedId),
          targetCellID: cellId,
          remarks: note,
        });
      } else {
        await wbcApi.cellAssignments.create({
          prisonerID: Number(selectedId),
          cellID: cellId,
          remarks: note,
        });
      }
      const isTopPick = recommendations.length > 0 && Number(recommendations[0].cellId) === cellId;
      await recordOutcome(isTopPick ? "Accepted" : "Overridden", cellId, note);
      setNotice(
        `${fullNameOf(selectedPrisoner)} ${selectedAssignment ? "transferred" : "assigned"} to cell ${assignTarget.cellNumber}.`
      );
      setAssignTarget(null);
      setRemarks("");
      setResult(null);
      setSelectedId(null);
      await loadData();
      loadHistory();
    } catch (err) {
      // The API re-checks capacity, security level, gender and separation rules before saving.
      setRecError(err.message || "The assignment was refused by the API safety checks.");
      setAssignTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleRejectAll = async () => {
    await recordOutcome("Rejected", null, "Rejected by Super Admin");
    setNotice("Recommendation marked as rejected. No assignment was made.");
    setResult(null);
    loadHistory();
  };

  const summary = history.summary;
  const acceptRate =
    summary && summary.decided > 0 ? `${Math.round((summary.accepted / summary.decided) * 100)}%` : "—";

  if (loading) return <LoadingSpinner label="Loading AI recommendation console..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="sa-stack" data-subview={subView}>
      {notice && (
        <div className="sa-banner sa-banner-success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>Dismiss</button>
        </div>
      )}

      <div className="sa-kpi-grid">
        <StatCard
          title="AI Engine"
          value={status ? (status.geminiConfigured ? "Gemini" : "Rules only") : "Unknown"}
          subtitle={status ? status.mode : "Status endpoint unreachable"}
          icon={BrainCircuit}
          accent={status?.geminiConfigured ? "blue" : "amber"}
        />
        <StatCard
          title="Model"
          value={status?.geminiModel || "—"}
          subtitle="Set Gemini:Model in the API settings"
          icon={Bot}
        />
        <StatCard
          title="History Store (MongoDB)"
          value={status ? (status.mongoReachable ? "Online" : status.mongoConfigured ? "Offline" : "Not set") : "—"}
          subtitle="wbc_ai_db.ai_cell_recommendations"
          icon={Database}
          accent={status?.mongoReachable ? "green" : "amber"}
        />
        <StatCard
          title="Accepted Top Pick"
          value={acceptRate}
          subtitle={summary ? `${summary.decided} of last ${summary.total} runs decided` : "No history yet"}
          icon={CheckCircle2}
        />
      </div>

      <div ref={resultsRef} />
      {(recLoading || result || recError) && (
        <section className="sa-card">
          <div className="sa-card-header">
            <div>
              <h3>
                Ranked cells for {selectedPrisoner ? fullNameOf(selectedPrisoner) : `Prisoner #${selectedId}`}
              </h3>
              <p className="sa-card-sub">
                {selectedAssignment
                  ? `Transfer from ${selectedCell?.cellNumber || "current cell"}.`
                  : "New placement."}{" "}
                {result?.source && (
                  <>
                    Source: <strong>{SOURCE_LABELS[result.source] || result.source}</strong>
                    {recommendationId && <span className="sa-muted-xs"> · {recommendationId}</span>}
                  </>
                )}
              </p>
            </div>
            {result && recommendations.length > 0 && (
              <button type="button" className="sa-btn sa-btn-ghost" onClick={handleRejectAll}>
                <XCircle size={14} /> Reject all
              </button>
            )}
          </div>

          {recLoading && <LoadingSpinner label="Checking eligible cells and asking Gemini to rank them..." />}
          {recError && (
            <div className="sa-form-error" role="alert">
              <span>{recError}</span>
            </div>
          )}
          {result?.fallbackReason && (
            <div className="sa-banner sa-banner-warn" role="status">
              <span>{result.fallbackReason}</span>
            </div>
          )}

          {result && !recLoading && recommendations.length === 0 && (
            <p className="sa-muted">No eligible cell is available for this prisoner right now.</p>
          )}

          {recommendations.length > 0 && (
            <div className="sa-horiz-bars">
              {visibleRecommendations.map((rec, idx) => (
                <div key={rec.cellId} className="sa-hbar-row">
                  <div className="sa-hbar-meta">
                    <strong>
                      {idx + 1}. Cell {rec.cellNumber}{" "}
                      <span className="sa-muted-xs">
                        {rec.building} · {rec.block}
                      </span>
                    </strong>
                    <span>Score {rec.score}</span>
                  </div>
                  <div className="sa-hbar-track">
                    <div
                      className="sa-hbar-fill"
                      style={{ width: `${Math.round(((Number(rec.score) || 0) / maxScore) * 100)}%` }}
                    />
                  </div>
                  {Array.isArray(rec.reasons) && rec.reasons.length > 0 && (
                    <ul className="sa-simple-list">
                      {rec.reasons.map((r, i) => (
                        <li key={`r-${i}`}>{r}</li>
                      ))}
                    </ul>
                  )}
                  {Array.isArray(rec.warnings) && rec.warnings.length > 0 && (
                    <ul className="sa-simple-list sa-text-danger">
                      {rec.warnings.map((w, i) => (
                        <li key={`w-${i}`}>{w}</li>
                      ))}
                    </ul>
                  )}
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      disabled={saving}
                      onClick={() => setAssignTarget(rec)}
                    >
                      {selectedAssignment ? "Transfer here" : "Assign here"}
                    </button>
                  </div>
                </div>
              ))}
              {recommendations.length > TOP_COUNT && (
                <button type="button" className="sa-btn sa-btn-ghost" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? `Show top ${TOP_COUNT} only` : `Show all ${recommendations.length} eligible cells`}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      <section className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              <Sparkles size={16} /> AI Cell Recommendations
            </h3>
            <p className="sa-card-sub">
              Pick an active prisoner. The API filters out every unsafe cell first (capacity, security level,
              gender, separation restrictions), then Gemini ranks the rest. Assigning still goes through the same
              server-side safety checks.
            </p>
          </div>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={loadData}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div className="sa-toolbar">
          <SearchBar value={search} onChange={setSearch} placeholder="Search prisoner by name, ID or classification..." />
          <label className="sa-checkbox-field">
            <input
              type="checkbox"
              checked={onlyUnassigned}
              onChange={(e) => setOnlyUnassigned(e.target.checked)}
            />
            <span>Only prisoners without a cell</span>
          </label>
        </div>

        <DataTable
          keyField={(row) => prisonerIdOf(row)}
          rows={candidates}
          emptyTitle="No matching prisoners"
          emptyDescription={onlyUnassigned ? "Every active prisoner already has a cell. Untick the filter to plan a transfer." : "Try another search."}
          columns={[
            { key: "id", header: "ID", render: (p) => <span className="sa-mono">#{prisonerIdOf(p)}</span> },
            { key: "name", header: "Prisoner", render: (p) => fullNameOf(p) },
            { key: "gender", header: "Gender", render: (p) => p.gender || "—" },
            { key: "class", header: "Classification", render: (p) => p.securityClassification || "—" },
            {
              key: "cell",
              header: "Current Cell",
              render: (p) => {
                const a = activeByPrisoner.get(Number(prisonerIdOf(p)));
                if (!a) return <StatusBadge status="Unassigned" />;
                const c = cellById.get(Number(a.cellID ?? a.cellId));
                return c?.cellNumber || `Cell #${a.cellID ?? a.cellId}`;
              },
            },
            {
              key: "action",
              header: "",
              render: (p) => (
                <button
                  type="button"
                  className="sa-btn sa-btn-primary"
                  disabled={recLoading}
                  onClick={() => runRecommendation(prisonerIdOf(p))}
                >
                  <Sparkles size={14} />{" "}
                  {activeByPrisoner.has(Number(prisonerIdOf(p))) ? "Suggest transfer" : "Suggest cell"}
                </button>
              ),
            },
          ]}
        />
        <p className="sa-muted-xs">Showing up to 15 prisoners. Search by name or ID to find others.</p>
      </section>

      <section className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              <History size={16} /> Recent Recommendation Runs
            </h3>
            <p className="sa-card-sub">
              Last 50 runs from every portal, with what staff did with them. Prisoner identities are not stored here.
            </p>
          </div>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={loadHistory} disabled={historyLoading}>
            <RefreshCw size={14} /> Reload
          </button>
        </div>
        {!history.available && !historyLoading ? (
          <p className="sa-muted">{history.message || "History is not available."}</p>
        ) : (
          <DataTable
            loading={historyLoading}
            keyField="recommendationId"
            rows={history.items}
            emptyTitle="No recommendation runs yet"
            emptyDescription="Runs appear here after anyone asks for cell suggestions."
            columns={[
              { key: "createdAt", header: "When", render: (r) => formatDateTime(r.createdAt) },
              { key: "source", header: "Source", render: (r) => SOURCE_LABELS[r.source] || r.source },
              { key: "securityClassification", header: "Classification", render: (r) => r.securityClassification || "—" },
              { key: "eligibleCellCount", header: "Eligible Cells" },
              {
                key: "top",
                header: "Top Pick",
                render: (r) => (r.topCellNumber ? `${r.topCellNumber} (${r.topScore ?? "—"})` : "—"),
              },
              {
                key: "outcome",
                header: "Outcome",
                render: (r) => <StatusBadge status={r.outcome || "Open"} />,
              },
            ]}
          />
        )}
      </section>

      <ConfirmationModal
        open={!!assignTarget}
        title={selectedAssignment ? "Confirm Transfer" : "Confirm Assignment"}
        message={
          assignTarget
            ? `${selectedAssignment ? "Transfer" : "Assign"} ${selectedPrisoner ? fullNameOf(selectedPrisoner) : "this prisoner"} to cell ${assignTarget.cellNumber}? The API re-checks every safety rule before saving.`
            : ""
        }
        confirmLabel={selectedAssignment ? "Transfer" : "Assign"}
        busy={saving}
        onCancel={() => setAssignTarget(null)}
        onConfirm={handleConfirmAssign}
      >
        <label className="sa-field">
          <span>Remarks (optional)</span>
          <input
            type="text"
            maxLength={255}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Reason for placement"
          />
        </label>
      </ConfirmationModal>
    </div>
  );
}

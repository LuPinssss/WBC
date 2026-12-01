import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, getAuthSession } from "./apiClient";

const PrisonerContext = createContext(null);

const DEFAULT_BUILDING = "Main Building";

const EMPTY_DAILY_STATS = {
  prisonersDelta: 0,
  availableSpacesDelta: 0,
  restrictionsDelta: 0,
  cellsDelta: 0,
  occupiedDelta: 0,
  maintenanceTransfers: 0,
  cellsEdited: 0,
};

const ALLOWED_UI_STATUSES = ["Active", "Inactive", "Isolation", "Medical"];

let caseSeq = 100;

async function fetchAllPages(path, pageSize = 200, concurrency = 5) {
  const sep = path.includes("?") ? "&" : "?";
  const firstRes = await apiRequest(`${path}${sep}page=1&pageSize=${pageSize}`);
  const firstRows = Array.isArray(firstRes.data) ? firstRes.data : [];
  if (firstRows.length < pageSize) {
    return { data: firstRows };
  }

  const all = [...firstRows];
  const totalCount = Number(firstRes.totalCount);
  if (Number.isFinite(totalCount) && totalCount <= firstRows.length) {
    return { data: all };
  }

  const maxPages = Number.isFinite(totalCount)
    ? Math.ceil(totalCount / pageSize)
    : 400;

  for (let start = 2; start <= maxPages; start += concurrency) {
    const batchCount = Math.min(concurrency, maxPages - start + 1);
    const pages = await Promise.all(
      Array.from({ length: batchCount }, (_, i) =>
        apiRequest(`${path}${sep}page=${start + i}&pageSize=${pageSize}`)
      )
    );
    let done = false;
    for (const res of pages) {
      const rows = Array.isArray(res.data) ? res.data : [];
      all.push(...rows);
      if (rows.length < pageSize) done = true;
    }
    if (done) break;
  }
  return { data: all };
}

export function formatDisplayId(prefix, id, dateLike) {
  const num = Number(id);
  const year = dateLike
    ? new Date(String(dateLike).slice(0, 10)).getFullYear() || new Date().getFullYear()
    : new Date().getFullYear();
  if (!Number.isFinite(num) || num <= 0) return String(id ?? "");
  return `${prefix}-${year}-${String(num).padStart(4, "0")}`;
}

export function getNextCaseNumber(existingPrisoners = [], sentences = []) {
  caseSeq += 1;
  const year = new Date().getFullYear();
  const maxFromPrisoners = existingPrisoners.reduce((max, p) => {
    const match = String(p.caseNumber || "").match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const maxFromSentences = sentences.reduce((max, s) => {
    const match = String(s.caseNumber || "").match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const nextNum = Math.max(maxFromPrisoners, maxFromSentences, caseSeq) + 1;
  caseSeq = nextNum;
  return `CR-${year}-${String(nextNum).padStart(4, "0")}`;
}

function normalizeSecurityTier(level) {
  const v = String(level ?? "").trim().toLowerCase();
  if (v === "high" || v === "maximum") return "High";
  if (v === "minimum") return "Minimum";
  return "Medium";
}

export function isClassificationCompatible(prisonerClass, cellClass) {
  if (!prisonerClass || !cellClass) return true;
  return normalizeSecurityTier(prisonerClass) === normalizeSecurityTier(cellClass);
}

function toBackendSecurityLevel(level) {
  return normalizeSecurityTier(level);
}

export function normalizeCellGender(raw) {
  const v = String(raw ?? "").trim().toLowerCase();
  if (!v) return "";
  if (v === "f" || v.includes("female")) return "Female";
  if (v === "m" || v.includes("male")) return "Male";
  return "";
}

function splitSentenceDuration(rawYears) {
  const rawStr = String(rawYears ?? "").trim();
  const numeric = Number(rawStr);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { years: 0, months: 0, days: 0 };
  }
  const years = Math.floor(numeric);
  const decMatch = rawStr.match(/\.(\d+)/);
  const decPart = decMatch ? decMatch[1] : "";
  let months = 0;
  if (years === 0 && decPart === "10") {
    months = 10;
  } else if (years === 0 && decPart === "11") {
    months = 11;
  } else {
    const fraction = Number((numeric - years).toFixed(4));
    months = fraction === 0.5 ? 5 : Math.floor(fraction * 10);
    if (fraction > 0 && months === 0) {
      months = 1;
    }
  }
  if (months > 11) {
    return { years: years + Math.floor(months / 12), months: months % 12, days: 0 };
  }
  return { years, months, days: 0 };
}

function normalizeUiStatus(rawStatus, legalStatus) {
  const candidate = String(rawStatus || legalStatus || "Active").trim().toLowerCase();
  if (candidate === "inactive" || candidate === "released") return "Inactive";
  if (candidate === "isolation") return "Isolation";
  if (candidate === "medical") return "Medical";
  return "Active";
}

function normalizePrisoner(raw, activeAssignments = [], activeRestrictions = [], sentences = []) {
  const numericId = Number(raw.prisonerID ?? raw.PrisonerID ?? raw.id);
  const prisonerId = Number.isFinite(numericId) && numericId > 0 ? numericId : raw.id;
  const admissionDate = raw.admissionDate ?? raw.AdmissionDate ?? "";

  const activeAssignment = activeAssignments.find(
    (a) => Number(a.prisonerID) === Number(prisonerId) && !a.releasedAt
  );
  const linkedRestrictions = activeRestrictions.filter(
    (r) =>
      r.isActive !== false &&
      (Number(r.prisonerID1) === Number(prisonerId) ||
        Number(r.prisonerID2) === Number(prisonerId))
  );
  const prisonerSentences = sentences
    .filter((s) => Number(s.prisonerID) === Number(prisonerId))
    .sort((a, b) => Number(b.sentenceID) - Number(a.sentenceID));
  const latestSentence = prisonerSentences[0];

  const rawClass =
    raw.securityClassification ??
    raw.SecurityClassification ??
    raw.classification ??
    "Medium";

  const rawStatus = raw.status ?? raw.Status ?? "";
  const legalStatus = raw.legalStatus ?? raw.LegalStatus ?? "Detained";
  const status = normalizeUiStatus(rawStatus, legalStatus);

  const categoryOrNature =
    raw.prisonerCategory ??
    raw.PrisonerCategory ??
    latestSentence?.sentenceNature ??
    raw.offense ??
    "—";

  return {
    ...raw,
    id: prisonerId,
    prisonerID: prisonerId,
    displayId: formatDisplayId("P", prisonerId, admissionDate),
    firstName: raw.firstName ?? raw.FirstName ?? "",
    lastName: raw.lastName ?? raw.LastName ?? "",
    dateOfBirth: raw.dateOfBirth ?? raw.DateOfBirth ?? "",
    gender: raw.gender ?? raw.Gender ?? "",
    address: raw.address ?? raw.Address ?? "",
    legalStatus,
    prisonerCategory: raw.prisonerCategory ?? raw.PrisonerCategory ?? "",
    securityClassification: rawClass,
    classification: rawClass,
    caseNumber: latestSentence?.caseNumber ?? raw.caseNumber ?? "—",
    offense: categoryOrNature,
    sentenceNature: latestSentence?.sentenceNature ?? "",
    sentenceYears: latestSentence?.sentenceYears ?? raw.sentenceYears ?? 0,
    sentenceMonths: latestSentence?.sentenceMonths ?? raw.sentenceMonths ?? 0,
    sentenceDays: latestSentence?.sentenceDays ?? raw.sentenceDays ?? 0,
    court: latestSentence?.courtName ?? raw.court ?? "",
    admissionDate,
    status,
    currentCell: activeAssignment ? activeAssignment.cellID : null,
    activeAssignmentId: activeAssignment ? activeAssignment.assignmentID : null,
    tempMaintenanceFrom: raw.tempMaintenanceFrom ?? null,
    separationFlag: linkedRestrictions.length > 0,
    separationNote: linkedRestrictions
      .map((r) => `${formatDisplayId("SR", r.restrictionID, r.dateRecorded)}: ${r.reason}`)
      .join("; "),
  };
}

function normalizeCell(raw, activeAssignments = []) {
  const numericId = Number(raw.cellID ?? raw.CellID ?? raw.id);
  const cellId = Number.isFinite(numericId) && numericId > 0 ? numericId : raw.id;
  const activeOccupants = activeAssignments
    .filter((a) => Number(a.cellID) === Number(cellId) && !a.releasedAt)
    .map((a) => Number(a.prisonerID));
  const secLevel = raw.securityLevel ?? raw.SecurityLevel ?? raw.classification ?? "Medium";
  const cap = Number(raw.capacity ?? raw.Capacity ?? 0);
  const cellNumber = raw.cellNumber ?? raw.CellNumber ?? "";
  const rawBuilding = String(raw.building ?? raw.Building ?? "").trim();
  const rawBlock = String(raw.block ?? raw.Block ?? "").trim();
  const cellType = raw.cellType ?? raw.CellType ?? "";
  const gender = normalizeCellGender(raw.gender ?? raw.Gender ?? cellType);

  return {
    ...raw,
    id: cellId,
    cellID: cellId,
    displayId: formatDisplayId("C", cellId),
    name: cellNumber || raw.name || `Cell ${cellId}`,
    cellNumber,
    building: rawBuilding || DEFAULT_BUILDING,
    block: rawBlock,
    securityLevel: secLevel,
    classification: secLevel,
    cellType,
    gender,
    capacity: cap,
    isSingleCell: cap === 1,
    isTempHolding: Boolean(raw.isTempHolding),
    status: raw.status ?? raw.Status ?? "Available",
    maintenanceStart: raw.maintenanceStart ?? "",
    maintenanceEnd: raw.maintenanceEnd ?? "",
    occupants: activeOccupants,
  };
}

function normalizeAssignment(raw) {
  const numericId = Number(raw.assignmentID ?? raw.AssignmentID ?? raw.id);
  const assignmentId = Number.isFinite(numericId) && numericId > 0 ? numericId : raw.id;
  const releasedAt = raw.releasedAt ?? raw.ReleasedAt ?? null;
  return {
    ...raw,
    id: assignmentId,
    assignmentID: assignmentId,
    prisonerID: Number(raw.prisonerID ?? raw.PrisonerID),
    cellID: Number(raw.cellID ?? raw.CellID),
    assignedByUserID: raw.assignedByUserID ?? raw.AssignedByUserID,
    assignedAt: raw.assignedAt ?? raw.AssignedAt,
    releasedAt,
    remarks: raw.remarks ?? raw.Remarks ?? "",
    isActive: !releasedAt,
  };
}

function normalizeRestriction(raw) {
  const numericId = Number(raw.restrictionID ?? raw.RestrictionID ?? raw.id);
  const restrictionId = Number.isFinite(numericId) && numericId > 0 ? numericId : raw.id;
  const isActive = raw.isActive ?? raw.IsActive ?? true;
  const p1 = Number(raw.prisonerID1 ?? raw.PrisonerID1);
  const p2 = Number(raw.prisonerID2 ?? raw.PrisonerID2);
  const dateRecorded = raw.dateRecorded ?? "";

  return {
    ...raw,
    id: restrictionId,
    restrictionID: restrictionId,
    displayId: formatDisplayId("SR", restrictionId, dateRecorded),
    prisonerID1: p1,
    prisonerID2: p2,
    prisonerA: p1,
    prisonerB: p2,
    level: "Mandatory",
    reason: raw.reason ?? raw.Reason ?? "",
    recordedBy: raw.recordedBy ?? "System Officer",
    dateRecorded,
    isActive,
    status: isActive ? "Active" : "Inactive",
  };
}

function normalizeSentence(raw) {
  const numericId = Number(raw.sentenceID ?? raw.SentenceID ?? raw.id);
  const sentenceId = Number.isFinite(numericId) && numericId > 0 ? numericId : raw.id;
  return {
    ...raw,
    id: sentenceId,
    sentenceID: sentenceId,
    prisonerID: Number(raw.prisonerID ?? raw.PrisonerID),
    caseNumber: raw.caseNumber ?? raw.CaseNumber ?? "",
    sentenceNature: raw.sentenceNature ?? raw.SentenceNature ?? "",
    sentenceYears: Number(raw.sentenceYears ?? raw.SentenceYears ?? 0),
    sentenceMonths: Number(raw.sentenceMonths ?? raw.SentenceMonths ?? 0),
    sentenceDays: Number(raw.sentenceDays ?? raw.SentenceDays ?? 0),
    sentencingDate: raw.sentencingDate ?? raw.SentencingDate ?? "",
    sentenceStartDate: raw.sentenceStartDate ?? raw.SentenceStartDate ?? "",
  };
}

function mergeBuildingsList(prevBuildings = [], normCells = []) {
  const bMap = new Map();
  bMap.set(DEFAULT_BUILDING, new Set());

  for (const b of prevBuildings) {
    if (!b?.name) continue;
    if (!bMap.has(b.name)) bMap.set(b.name, new Set());
    for (const bl of b.blocks || []) {
      if (bl) bMap.get(b.name).add(bl);
    }
  }

  for (const cell of normCells) {
    const bName = cell.building || DEFAULT_BUILDING;
    if (!bMap.has(bName)) bMap.set(bName, new Set());
    if (cell.block) bMap.get(bName).add(cell.block);
  }

  const ordered = [];
  if (bMap.has(DEFAULT_BUILDING)) {
    ordered.push({
      name: DEFAULT_BUILDING,
      blocks: Array.from(bMap.get(DEFAULT_BUILDING)),
    });
    bMap.delete(DEFAULT_BUILDING);
  }

  for (const [name, blockSet] of bMap.entries()) {
    ordered.push({
      name,
      blocks: Array.from(blockSet),
    });
  }

  return ordered;
}

function normalizeRecommendationItem(raw) {
  const cellId = Number(raw.cellId ?? raw.CellID ?? raw.cellID);
  return {
    cellId,
    cellNumber: raw.cellNumber ?? raw.CellNumber ?? "",
    building: raw.building ?? raw.Building ?? DEFAULT_BUILDING,
    block: raw.block ?? raw.Block ?? "General",
    score: Number(raw.score ?? raw.Score ?? 0),
    reasons: Array.isArray(raw.reasons ?? raw.Reasons)
      ? (raw.reasons ?? raw.Reasons).filter(Boolean)
      : [],
    warnings: Array.isArray(raw.warnings ?? raw.Warnings)
      ? (raw.warnings ?? raw.Warnings).filter(Boolean)
      : [],
  };
}

export function PrisonerProvider({ children }) {
  const session = getAuthSession();
  const currentOfficer =
    [session?.firstName ?? session?.FirstName, session?.lastName ?? session?.LastName]
      .filter(Boolean)
      .join(" ") ||
    session?.email ||
    session?.Email ||
    "Employee Officer";

  const [prisoners, setPrisoners] = useState([]);
  const [sentences, setSentences] = useState([]);
  const [cells, setCells] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [restrictions, setRestrictions] = useState([]);
  const [buildings, setBuildings] = useState([{ name: DEFAULT_BUILDING, blocks: [] }]);
  const [dbHistory, setDbHistory] = useState({});
  const [liveHistory, setLiveHistory] = useState({});
  const [dailyStats, setDailyStats] = useState(EMPTY_DAILY_STATS);
  const [activityLog, setActivityLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cellHistory = useMemo(() => {
    const merged = {};
    const keys = new Set([
      ...Object.keys(dbHistory || {}),
      ...Object.keys(liveHistory || {}),
    ]);
    for (const key of keys) {
      const sessionRows = Array.isArray(liveHistory[key]) ? liveHistory[key] : [];
      const persistedRows = Array.isArray(dbHistory[key]) ? dbHistory[key] : [];
      merged[key] = [...sessionRows, ...persistedRows];
    }
    return merged;
  }, [dbHistory, liveHistory]);

  const logActivity = useCallback(
    (type, message) => {
      setActivityLog((prev) => [
        {
          id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          type,
          message,
          officer: currentOfficer,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev.slice(0, 49),
      ]);
    },
    [currentOfficer]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, cRes, aRes, rRes, sRes] = await Promise.all([
        apiRequest("/api/prisoners"),
        apiRequest("/api/cells"),
        fetchAllPages("/api/cellassignments"),
        fetchAllPages("/api/separationrestrictions"),
        apiRequest("/api/prisonersentences").catch(() => ({ data: [] })),
      ]);

      const normAssignments = (Array.isArray(aRes.data) ? aRes.data : []).map(normalizeAssignment);
      const activeAssignments = normAssignments.filter((a) => !a.releasedAt);
      const normRestrictions = (Array.isArray(rRes.data) ? rRes.data : []).map(normalizeRestriction);
      const normSentences = (Array.isArray(sRes.data) ? sRes.data : []).map(normalizeSentence);
      const normCells = (Array.isArray(cRes.data) ? cRes.data : [])
        .map((c) => normalizeCell(c, activeAssignments))
        .filter((c) => c.status !== "Inactive");
      const normPrisoners = (Array.isArray(pRes.data) ? pRes.data : []).map((p) =>
        normalizePrisoner(p, activeAssignments, normRestrictions, normSentences)
      );

      const nextDbHistory = {};
      const sortedAssignments = [...normAssignments].sort(
        (a, b) => Number(b.assignmentID) - Number(a.assignmentID)
      );
      for (const a of sortedAssignments) {
        const pid = Number(a.prisonerID);
        if (!pid) continue;
        if (!nextDbHistory[pid]) nextDbHistory[pid] = [];

        if (a.releasedAt) {
          nextDbHistory[pid].push({
            id: `DB-REL-${a.assignmentID}`,
            date: String(a.releasedAt).slice(0, 10),
            cell: formatDisplayId("C", a.cellID),
            action: `Released from ${formatDisplayId("C", a.cellID)}${a.remarks ? ` (${a.remarks})` : ""}`,
            officer: currentOfficer,
          });
        }

        nextDbHistory[pid].push({
          id: `DB-ASG-${a.assignmentID}`,
          date: a.assignedAt ? String(a.assignedAt).slice(0, 10) : "—",
          cell: formatDisplayId("C", a.cellID),
          action: a.remarks || `Assigned to ${formatDisplayId("C", a.cellID)}`,
          officer: currentOfficer,
        });
      }

      setBuildings((prev) => mergeBuildingsList(prev, normCells));
      setAssignments(normAssignments);
      setRestrictions(normRestrictions);
      setSentences(normSentences);
      setCells(normCells);
      setPrisoners(normPrisoners);
      setDbHistory(nextDbHistory);
    } catch (err) {
      setError(err.message || "Failed to load data from backend API.");
    } finally {
      setLoading(false);
    }
  }, [currentOfficer]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  function addBuilding(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return { ok: false, error: "Building name is required." };
    setBuildings((prev) => {
      const exists = prev.some((b) => b.name.toLowerCase() === trimmed.toLowerCase());
      return exists ? prev : [...prev, { name: trimmed, blocks: [] }];
    });
    return { ok: true };
  }

  function addBlockToBuilding(buildingName, blockName) {
    const bTrim = String(buildingName || "").trim();
    const blTrim = String(blockName || "").trim();
    if (!bTrim || !blTrim) {
      return { ok: false, error: "Select a building and enter a block name." };
    }
    setBuildings((prev) =>
      prev.map((b) =>
        b.name === bTrim && !b.blocks.some((bl) => bl.toLowerCase() === blTrim.toLowerCase())
          ? { ...b, blocks: [...b.blocks, blTrim] }
          : b
      )
    );
    return { ok: true };
  }

  const getActiveRestrictionsForPrisoner = useCallback(
    (prisonerId) => {
      const targetId = Number(prisonerId);
      return restrictions.filter(
        (r) =>
          (r.status === "Active" || r.isActive !== false) &&
          (Number(r.prisonerA) === targetId || Number(r.prisonerB) === targetId)
      );
    },
    [restrictions]
  );

  function hasRestrictionWithOccupants(prisonerId, occupantIds = []) {
    const pId = Number(prisonerId);
    const activeRules = getActiveRestrictionsForPrisoner(pId);
    if (activeRules.length === 0) return false;
    const restrictedIds = new Set(
      activeRules.map((r) =>
        Number(r.prisonerA) === pId ? Number(r.prisonerB) : Number(r.prisonerA)
      )
    );
    return occupantIds.some((occId) => Number(occId) !== pId && restrictedIds.has(Number(occId)));
  }

  async function addSentence(dto) {
    try {
      const { data } = await apiRequest("/api/prisonersentences", {
        method: "POST",
        body: JSON.stringify(dto),
      });
      await refreshAll();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function updateSentence(id, dto) {
    try {
      const { data } = await apiRequest(`/api/prisonersentences/${Number(id)}`, {
        method: "PUT",
        body: JSON.stringify(dto),
      });
      await refreshAll();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function addPrisoner(dto) {
    try {
      const chosenClass =
        dto.securityClassification ??
        dto.SecurityClassification ??
        dto.classification ??
        "Medium";
      const offenseText = dto.prisonerCategory ?? dto.PrisonerCategory ?? dto.offense ?? null;
      const admissionDate =
        dto.admissionDate ?? dto.AdmissionDate ?? new Date().toISOString().slice(0, 10);
      const docketNumber = String(dto.caseNumber ?? "").trim();
      const uiStatus = ALLOWED_UI_STATUSES.includes(dto.status) ? dto.status : "Active";

      const payload = {
        FirstName: dto.firstName ?? dto.FirstName ?? "",
        LastName: dto.lastName ?? dto.LastName ?? "",
        DateOfBirth: dto.dateOfBirth ?? dto.DateOfBirth,
        Gender: dto.gender ?? dto.Gender ?? "",
        LegalStatus: dto.legalStatus ?? dto.LegalStatus ?? "Detained",
        PrisonerCategory: offenseText,
        SecurityClassification: toBackendSecurityLevel(chosenClass),
        AdmissionDate: admissionDate,
      };
      const { data } = await apiRequest("/api/prisoners", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const createdId = Number(data?.prisonerID ?? data?.PrisonerID ?? 0);
      const duration = splitSentenceDuration(dto.sentenceYears ?? 0);

      if (createdId > 0 && docketNumber) {
        await apiRequest("/api/prisonersentences", {
          method: "POST",
          body: JSON.stringify({
            PrisonerID: createdId,
            CaseNumber: docketNumber,
            SentenceNature: offenseText || "Fixed Term",
            SentenceYears: duration.years,
            SentenceMonths: duration.months,
            SentenceDays: duration.days,
            SentencingDate: admissionDate,
            SentenceStartDate: admissionDate,
          }),
        }).catch(() => {});

        if (uiStatus === "Inactive") {
          await apiRequest(`/api/prisoners/${createdId}`, { method: "DELETE" }).catch(() => {});
        }
      }

      await refreshAll();
      setDailyStats((s) => ({ ...s, prisonersDelta: s.prisonersDelta + 1 }));
      logActivity("Prisoner", `Created prisoner ${payload.FirstName} ${payload.LastName}`);
      return { ok: true, data, id: createdId || undefined };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function updatePrisoner(id, dto) {
    const numId = Number(id);
    const currentRecord = prisoners.find(
      (p) => Number(p.id) === numId || Number(p.prisonerID) === numId
    );
    const activeRules = getActiveRestrictionsForPrisoner(numId);
    const nextStatus = ALLOWED_UI_STATUSES.includes(dto.status)
      ? dto.status
      : currentRecord?.status || "Active";

    if (nextStatus === "Inactive" && activeRules.length > 0) {
      return {
        ok: false,
        error: `Cannot set ${formatDisplayId("P", numId)} to Inactive while ${activeRules.length} active separation restriction(s) exist. Resolve restrictions first.`,
      };
    }

    try {
      const chosenClass =
        dto.securityClassification ??
        dto.SecurityClassification ??
        dto.classification ??
        currentRecord?.classification ??
        "Medium";
      const offenseText =
        dto.prisonerCategory ??
        dto.PrisonerCategory ??
        dto.offense ??
        currentRecord?.offense ??
        null;

      const payload = {
        FirstName: dto.firstName ?? dto.FirstName ?? currentRecord?.firstName ?? "",
        LastName: dto.lastName ?? dto.LastName ?? currentRecord?.lastName ?? "",
        DateOfBirth: dto.dateOfBirth ?? dto.DateOfBirth ?? currentRecord?.dateOfBirth,
        Gender: dto.gender ?? dto.Gender ?? currentRecord?.gender ?? "",
        LegalStatus: dto.legalStatus ?? dto.LegalStatus ?? currentRecord?.legalStatus ?? "Detained",
        PrisonerCategory: offenseText,
        SecurityClassification: toBackendSecurityLevel(chosenClass),
      };

      const { data } = await apiRequest(`/api/prisoners/${numId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      const duration = splitSentenceDuration(dto.sentenceYears ?? currentRecord?.sentenceYears ?? 0);
      const existingSentence = sentences
        .filter((s) => Number(s.prisonerID) === numId)
        .sort((a, b) => Number(b.sentenceID) - Number(a.sentenceID))[0];

      const trimmedCase = String(dto.caseNumber ?? "").trim();
      const resolvedCaseNumber = trimmedCase || existingSentence?.caseNumber || "";

      if (existingSentence && resolvedCaseNumber) {
        await apiRequest(`/api/prisonersentences/${existingSentence.sentenceID}`, {
          method: "PUT",
          body: JSON.stringify({
            CaseNumber: resolvedCaseNumber,
            SentenceNature: offenseText || existingSentence.sentenceNature || "Fixed Term",
            SentenceYears: duration.years,
            SentenceMonths: duration.months,
            SentenceDays: duration.days,
          }),
        }).catch(() => {});
      } else if (resolvedCaseNumber) {
        const today = new Date().toISOString().slice(0, 10);
        await apiRequest("/api/prisonersentences", {
          method: "POST",
          body: JSON.stringify({
            PrisonerID: numId,
            CaseNumber: resolvedCaseNumber,
            SentenceNature: offenseText || "Fixed Term",
            SentenceYears: duration.years,
            SentenceMonths: duration.months,
            SentenceDays: duration.days,
            SentencingDate: today,
            SentenceStartDate: today,
          }),
        }).catch(() => {});
      }

      if (nextStatus === "Inactive" && currentRecord?.status !== "Inactive") {
        const activeAssign = assignments.find(
          (a) => Number(a.prisonerID) === numId && !a.releasedAt
        );
        if (activeAssign?.assignmentID) {
          await apiRequest(
            `/api/cellassignments/${Number(activeAssign.assignmentID)}?reason=${encodeURIComponent(
              "Released prior to marking prisoner Inactive"
            )}`,
            { method: "DELETE" }
          ).catch(() => {});
        }
        await apiRequest(`/api/prisoners/${numId}`, { method: "DELETE" });
      }

      await refreshAll();
      logActivity(
        "Prisoner",
        `Updated prisoner ${formatDisplayId("P", numId)} (Status: ${nextStatus})`
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function deletePrisoner(id) {
    const numId = Number(id);
    const target = prisoners.find(
      (p) => Number(p.id) === numId || Number(p.prisonerID) === numId
    );
    const label = target?.displayId || formatDisplayId("P", numId);

    const activeRules = getActiveRestrictionsForPrisoner(numId);
    if (activeRules.length > 0) {
      return {
        ok: false,
        error: `Cannot remove ${label} while ${activeRules.length} active separation restriction(s) (${activeRules
          .map((r) => r.displayId || r.id)
          .join(", ")}) exist. Remove or resolve those restrictions first.`,
      };
    }

    try {
      const activeAssignment = assignments.find(
        (a) => Number(a.prisonerID) === numId && !a.releasedAt
      );
      if (activeAssignment?.assignmentID) {
        await apiRequest(
          `/api/cellassignments/${Number(activeAssignment.assignmentID)}?reason=${encodeURIComponent(
            "Released prior to record removal"
          )}`,
          { method: "DELETE" }
        ).catch(() => {});
      }

      try {
        await apiRequest(`/api/prisoners/${numId}`, { method: "DELETE" });
      } catch (err) {
        const msg = String(err?.message || "");
        if (err?.status === 409 && msg.toLowerCase().includes("already inactive")) {
          setPrisoners((prev) =>
            prev.filter(
              (p) => Number(p.id) !== numId && Number(p.prisonerID) !== numId
            )
          );
          return { ok: true };
        }
        throw err;
      }

      setPrisoners((prev) =>
        prev.filter(
          (p) => Number(p.id) !== numId && Number(p.prisonerID) !== numId
        )
      );
      await refreshAll();
      setDailyStats((s) => ({ ...s, prisonersDelta: s.prisonersDelta - 1 }));
      logActivity("Prisoner", `Deleted prisoner record ${label}`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err?.status === 409
            ? `Conflict (409): ${err.message || `Release ${label}'s active cell assignment before removing.`}`
            : err.message || "Failed to delete prisoner.",
      };
    }
  }

  async function addCell(dto) {
    try {
      const chosenClass =
        dto.securityLevel ?? dto.SecurityLevel ?? dto.classification ?? "Medium";
      const buildingVal =
        String(dto.building ?? dto.Building ?? "").trim() || DEFAULT_BUILDING;
      const blockVal = String(dto.block ?? dto.Block ?? "").trim() || null;

      const genderVal = normalizeCellGender(dto.gender ?? dto.Gender);
      const payload = {
        CellNumber: String(dto.cellNumber ?? dto.CellNumber ?? dto.name ?? "").trim(),
        Building: buildingVal,
        Block: blockVal,
        SecurityLevel: toBackendSecurityLevel(chosenClass),
        CellType: dto.cellType ?? dto.CellType ?? (genderVal || null),
        Gender: genderVal || null,
        Capacity: Number(dto.capacity ?? dto.Capacity ?? 1),
        Status: dto.status ?? dto.Status ?? "Available",
      };
      const { data } = await apiRequest("/api/cells", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      await refreshAll();
      setDailyStats((s) => ({
        ...s,
        cellsDelta: s.cellsDelta + 1,
        availableSpacesDelta: payload.Capacity,
      }));
      logActivity("Cell", `Created cell ${payload.CellNumber}`);
      return { ok: true, data, id: data?.cellID ?? data?.CellID };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function updateCell(id, dto) {
    const numId = Number(id);
    const targetCell = cells.find((c) => Number(c.id) === numId);
    const chosenClass =
      dto.securityLevel ??
      dto.SecurityLevel ??
      dto.classification ??
      targetCell?.classification ??
      "Medium";
    const buildingVal =
      String(
        dto.building !== undefined ? dto.building : dto.Building ?? targetCell?.building ?? ""
      ).trim() || DEFAULT_BUILDING;
    const blockVal =
      String(
        dto.block !== undefined ? dto.block : dto.Block ?? targetCell?.block ?? ""
      ).trim() || null;

    const genderVal = normalizeCellGender(
      dto.gender !== undefined ? dto.gender : dto.Gender ?? targetCell?.gender ?? targetCell?.cellType
    );

    const payload = {
      CellNumber: String(
        dto.cellNumber ?? dto.CellNumber ?? dto.name ?? targetCell?.cellNumber ?? ""
      ).trim(),
      Building: buildingVal,
      Block: blockVal,
      SecurityLevel: toBackendSecurityLevel(chosenClass),
      CellType:
        dto.cellType !== undefined
          ? dto.cellType
          : dto.CellType ?? targetCell?.cellType ?? null,
      Gender: genderVal || null,
      Capacity: Number(dto.capacity ?? dto.Capacity ?? targetCell?.capacity ?? 1),
      Status: dto.status ?? dto.Status ?? targetCell?.status ?? "Available",
    };

    try {
      const { data } = await apiRequest(`/api/cells/${numId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      await refreshAll();
      setDailyStats((s) => ({ ...s, cellsEdited: s.cellsEdited + 1 }));
      logActivity("Cell", `Updated cell ${formatDisplayId("C", numId)}`);
      return { ok: true, data };
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        needsMaintenanceTransfer:
          payload.Status === "Maintenance" && (targetCell?.occupants?.length || 0) > 0,
      };
    }
  }

  async function deactivateCell(id) {
    const numId = Number(id);
    try {
      await apiRequest(`/api/cells/${numId}`, { method: "DELETE" });
      await refreshAll();
      setDailyStats((s) => ({ ...s, cellsDelta: s.cellsDelta - 1 }));
      logActivity("Cell", `Deactivated cell ${formatDisplayId("C", numId)}`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err?.status === 409
            ? err.message ||
              `Cannot remove ${formatDisplayId("C", numId)}: active prisoner assignments exist in the database.`
            : err.message || "Failed to remove cell.",
      };
    }
  }

  async function assignPrisonerToCell(prisonerId, cellId, remarks = "") {
    const pId = Number(prisonerId);
    const cId = Number(cellId);
    try {
      const { data } = await apiRequest("/api/cellassignments", {
        method: "POST",
        body: JSON.stringify({
          PrisonerID: pId,
          CellID: cId,
          Remarks: remarks || null,
        }),
      });
      setLiveHistory((prev) => ({
        ...prev,
        [pId]: [
          {
            id: `HIST-${Date.now()}`,
            date: new Date().toISOString().slice(0, 10),
            cell: formatDisplayId("C", cId),
            action: remarks || `Assigned to ${formatDisplayId("C", cId)}`,
            officer: currentOfficer,
          },
          ...(prev[pId] || []),
        ],
      }));
      await refreshAll();
      setDailyStats((s) => ({
        ...s,
        occupiedDelta: 1,
        availableSpacesDelta: -1,
      }));
      logActivity(
        "Cell Assignment",
        `Assigned ${formatDisplayId("P", pId)} to ${formatDisplayId("C", cId)}`
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function releaseAssignment(assignmentId, reason = "Released from cell") {
    const aId = Number(assignmentId);
    try {
      const q = reason ? `?reason=${encodeURIComponent(reason)}` : "";
      await apiRequest(`/api/cellassignments/${aId}${q}`, {
        method: "DELETE",
      });
      await refreshAll();
      setDailyStats((s) => ({
        ...s,
        occupiedDelta: -1,
        availableSpacesDelta: 1,
      }));
      logActivity("Cell Assignment", `Released assignment #${aId}`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function removePrisonerFromCell(prisonerId, reason = "Removed from cell") {
    const pId = Number(prisonerId);
    const active = assignments.find((a) => Number(a.prisonerID) === pId && !a.releasedAt);
    if (!active) {
      return { ok: false, error: "No active cell assignment found for this prisoner." };
    }
    const res = await releaseAssignment(active.assignmentID, reason);
    if (res.ok) {
      setLiveHistory((prev) => ({
        ...prev,
        [pId]: [
          {
            id: `HIST-${Date.now()}`,
            date: new Date().toISOString().slice(0, 10),
            cell: formatDisplayId("C", active.cellID),
            action: reason,
            officer: currentOfficer,
          },
          ...(prev[pId] || []),
        ],
      }));
    }
    return res;
  }

  async function movePrisonerToCell(
    prisonerId,
    targetCellId,
    reason = "Relocated",
    forceTransfer = false
  ) {
    const pId = Number(prisonerId);
    const cId = Number(targetCellId);
    const current = assignments.find((a) => Number(a.prisonerID) === pId && !a.releasedAt);

    if (!current && !forceTransfer) {
      return assignPrisonerToCell(pId, cId, reason);
    }

    const fromLabel = current ? formatDisplayId("C", current.cellID) : "previous cell";

    try {
      const { data } = await apiRequest("/api/cellassignments/transfer", {
        method: "POST",
        body: JSON.stringify({
          PrisonerID: pId,
          TargetCellID: cId,
          Remarks: reason || "Transferred",
        }),
      });

      const today = new Date().toISOString().slice(0, 10);
      setLiveHistory((prev) => ({
        ...prev,
        [pId]: [
          {
            id: `HIST-${Date.now()}-IN`,
            date: today,
            cell: formatDisplayId("C", cId),
            action: `${reason || "Transferred"} (from ${fromLabel} to ${formatDisplayId("C", cId)})`,
            officer: currentOfficer,
          },
          {
            id: `HIST-${Date.now()}-OUT`,
            date: today,
            cell: fromLabel,
            action: `Released on transfer to ${formatDisplayId("C", cId)} (${reason || "Relocated"})`,
            officer: currentOfficer,
          },
          ...(prev[pId] || []),
        ],
      }));

      await refreshAll();
      logActivity(
        "Cell Assignment",
        `Transferred ${formatDisplayId("P", pId)} from ${fromLabel} to ${formatDisplayId("C", cId)}`
      );
      return { ok: true, data };
    } catch (err) {
      if (/does not currently have an active/i.test(String(err?.message || ""))) {
        return assignPrisonerToCell(pId, cId, reason);
      }
      return { ok: false, error: err.message };
    }
  }

  const getCellRecommendations = useCallback(
    async (prisonerId) => {
      const pId = Number(prisonerId);
      if (!Number.isFinite(pId) || pId <= 0) {
        return {
          ok: false,
          error: "Valid prisoner ID is required.",
          recommendationId: null,
          source: "RuleFallback",
          fallbackReason: null,
          recommendations: [],
        };
      }

      try {
        const { data } = await apiRequest(
          `/api/cellassignments/recommendations?prisonerId=${pId}`
        );
        const rawList = Array.isArray(data?.recommendations ?? data?.Recommendations)
          ? data.recommendations ?? data.Recommendations
          : [];
        const list = rawList
          .map(normalizeRecommendationItem)
          .filter((item) => Number.isFinite(item.cellId) && item.cellId > 0);

        return {
          ok: true,
          recommendationId: data?.recommendationId ?? data?.RecommendationId ?? null,
          source: data?.source ?? data?.Source ?? "Gemini",
          fallbackReason: data?.fallbackReason ?? data?.FallbackReason ?? null,
          recommendations: list,
        };
      } catch (err) {
        const prisoner = prisoners.find(
          (p) => Number(p.id) === pId || Number(p.prisonerID) === pId
        );
        const activeRules = getActiveRestrictionsForPrisoner(pId);
        const blockedPrisonerIds = new Set(
          activeRules.map((r) =>
            Number(r.prisonerA) === pId ? Number(r.prisonerB) : Number(r.prisonerA)
          )
        );
        const preferSingle =
          activeRules.length > 0 ||
          prisoner?.classification === "High" ||
          prisoner?.classification === "Maximum";

        const fallbackList = cells
          .filter((c) => {
            if (c.isTempHolding) return false;
            if (prisoner?.currentCell && Number(prisoner.currentCell) === Number(c.id)) return false;
            const st = String(c.status || "").toLowerCase();
            if (st === "inactive" || st === "maintenance") return false;
            if (!c.capacity || c.occupants.length >= c.capacity) return false;
            if (
              prisoner?.classification &&
              !isClassificationCompatible(prisoner.classification, c.classification)
            ) {
              return false;
            }
            const prisonerGender = normalizeCellGender(prisoner?.gender);
            if (prisonerGender && c.gender && prisonerGender !== c.gender) {
              return false;
            }
            if (
              c.occupants.some(
                (occId) => Number(occId) !== pId && blockedPrisonerIds.has(Number(occId))
              )
            ) {
              return false;
            }
            return true;
          })
          .map((c) => {
            const freeBeds = c.capacity - c.occupants.length;
            let score = 60 + (c.occupants.length === 0 ? 20 : Math.min(15, freeBeds * 5));
            const reasons = ["Local rule match: security & zero separation conflicts"];
            const warnings = [];
            if (c.occupants.length === 0) {
              reasons.push("Empty cell (0 active occupants)");
            } else {
              reasons.push(`${freeBeds} of ${c.capacity} bed(s) available`);
            }
            if (preferSingle && c.capacity === 1) {
              score += 15;
              reasons.push("Single-capacity cell fits custody/separation profile");
            }
            return {
              cellId: Number(c.id),
              cellNumber: c.cellNumber || c.name,
              building: c.building || DEFAULT_BUILDING,
              block: c.block || "General",
              score: Math.min(99, score),
              reasons,
              warnings,
            };
          })
          .sort((a, b) => b.score - a.score || a.cellId - b.cellId);

        return {
          ok: true,
          recommendationId: null,
          source: "RuleFallback",
          fallbackReason: err?.message || "Used local rule fallback",
          recommendations: fallbackList,
        };
      }
    },
    [prisoners, cells, getActiveRestrictionsForPrisoner]
  );

  const recordRecommendationOutcome = useCallback(
    async ({ recommendationId, prisonerId, chosenCellId = null, outcome, notes = "" }) => {
      if (!recommendationId || !outcome) return { ok: false };
      try {
        await apiRequest("/api/cellassignments/recommendations/outcome", {
          method: "POST",
          body: JSON.stringify({
            RecommendationId: String(recommendationId),
            PrisonerID: Number(prisonerId),
            ChosenCellID: chosenCellId != null ? Number(chosenCellId) : null,
            Outcome: String(outcome),
            Notes: notes ? String(notes).trim() : null,
          }),
        });
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
    []
  );

  async function submitCellAssignment({
    prisonerId,
    toCellId,
    reason = "",
    recommendationId = null,
    recommendedCellIds = [],
  }) {
    const pId = Number(prisonerId);
    const cId = Number(toCellId);
    const trimmedReason = String(reason || "").trim();

    if (!Number.isFinite(pId) || pId <= 0) {
      return { ok: false, error: "Select a valid prisoner first." };
    }
    if (!Number.isFinite(cId) || cId <= 0) {
      return { ok: false, error: "Select a valid destination cell." };
    }
    if (!trimmedReason) {
      return { ok: false, error: "Provide an assignment or transfer reason." };
    }

    const targetPrisoner = prisoners.find(
      (p) => Number(p.id) === pId || Number(p.prisonerID) === pId
    );
    const targetCell = cells.find((c) => Number(c.id) === cId);

    if (targetPrisoner && targetCell) {
      if (targetPrisoner.currentCell && Number(targetPrisoner.currentCell) === cId) {
        return { ok: false, error: "Prisoner is already in this cell." };
      }
      if (!isClassificationCompatible(targetPrisoner.classification, targetCell.classification)) {
        return {
          ok: false,
          error: "Prisoner security classification does not match the target cell security level.",
        };
      }
      const pGender = normalizeCellGender(targetPrisoner.gender);
      if (pGender && targetCell.gender && pGender !== targetCell.gender) {
        return {
          ok: false,
          error: `Cannot assign: cell is designated for ${targetCell.gender} prisoners.`,
        };
      }
      if (hasRestrictionWithOccupants(pId, targetCell.occupants || [])) {
        return {
          ok: false,
          error:
            "Prisoner cannot share the same cell with an inmate they have an active separation restriction with.",
        };
      }
    }

    const isTransfer = Boolean(targetPrisoner?.currentCell);
    const actionLabel = isTransfer
      ? `Transfer (${trimmedReason})`
      : `Assigned (${trimmedReason})`;

    let didTransfer = isTransfer;
    let res = isTransfer
      ? await movePrisonerToCell(pId, cId, actionLabel)
      : await assignPrisonerToCell(pId, cId, actionLabel);

    if (!res.ok && !isTransfer && /already has an active/i.test(String(res.error || ""))) {
      didTransfer = true;
      res = await movePrisonerToCell(pId, cId, `Transfer (${trimmedReason})`, true);
    }

    if (!res.ok) {
      if (recommendationId) {
        await recordRecommendationOutcome({
          recommendationId,
          prisonerId: pId,
          chosenCellId: cId,
          outcome: "Rejected",
          notes: res.error,
        });
      }
      return res;
    }

    if (recommendationId) {
      const isRecommended = recommendedCellIds.map(Number).includes(cId);
      await recordRecommendationOutcome({
        recommendationId,
        prisonerId: pId,
        chosenCellId: cId,
        outcome: isRecommended ? "Accepted" : "Overridden",
        notes: trimmedReason,
      });
    }

    return {
      ok: true,
      record: {
        id:
          res.data?.assignmentID ??
          res.data?.AssignmentID ??
          `ASG-${Date.now()}`,
        prisonerId: pId,
        toCellId: cId,
        type: didTransfer ? "Transfer" : "New",
        reason: trimmedReason,
      },
    };
  }

  async function transferAllForMaintenance(cellId) {
    const cId = Number(cellId);
    const activeInCell = assignments.filter((a) => Number(a.cellID) === cId && !a.releasedAt);
    for (const a of activeInCell) {
      const rel = await releaseAssignment(a.assignmentID, "Temporary maintenance transfer");
      if (!rel.ok) return rel;
    }
    setDailyStats((s) => ({
      ...s,
      maintenanceTransfers: s.maintenanceTransfers + activeInCell.length,
      occupiedDelta: activeInCell.length > 0 ? -activeInCell.length : s.occupiedDelta,
    }));
    return { ok: true };
  }

  async function bringBackMaintenancePrisoners(cellId, prisonerIds = []) {
    const cId = Number(cellId);
    const res = await updateCell(cId, { status: "Available" });
    if (!res.ok) return res;
    for (const pId of prisonerIds) {
      await assignPrisonerToCell(Number(pId), cId, "Returned after maintenance");
    }
    if (prisonerIds.length > 0) {
      setDailyStats((s) => ({ ...s, occupiedDelta: prisonerIds.length }));
    }
    return { ok: true };
  }

  async function addRestriction(dto) {
    try {
      const payload = {
        PrisonerID1: Number(dto.prisonerID1 ?? dto.PrisonerID1 ?? dto.prisonerA),
        PrisonerID2: Number(dto.prisonerID2 ?? dto.PrisonerID2 ?? dto.prisonerB),
        Reason: (dto.reason ?? dto.Reason ?? "").trim(),
      };
      const { data } = await apiRequest("/api/separationrestrictions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      await refreshAll();
      setDailyStats((s) => ({ ...s, restrictionsDelta: s.restrictionsDelta + 1 }));
      logActivity(
        "Restriction",
        `Created restriction between ${formatDisplayId("P", payload.PrisonerID1)} and ${formatDisplayId("P", payload.PrisonerID2)}`
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function updateRestriction(id, patch) {
    const rId = Number(id);
    try {
      const reason =
        typeof patch === "string" ? patch : patch?.reason ?? patch?.Reason ?? "";
      const { data } = await apiRequest(`/api/separationrestrictions/${rId}`, {
        method: "PUT",
        body: JSON.stringify({ Reason: String(reason).trim() }),
      });
      await refreshAll();
      logActivity("Restriction", `Updated restriction ${formatDisplayId("SR", rId)}`);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function deleteRestriction(id, reason = "Deactivated via Employee UI") {
    const rId = Number(id);
    try {
      const q = reason ? `?reason=${encodeURIComponent(reason)}` : "";
      await apiRequest(`/api/separationrestrictions/${rId}${q}`, {
        method: "DELETE",
      });
      await refreshAll();
      setDailyStats((s) => ({ ...s, restrictionsDelta: -1 }));
      logActivity("Restriction", `Deactivated restriction ${formatDisplayId("SR", rId)}`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  return (
    <PrisonerContext.Provider
      value={{
        currentOfficer,
        prisoners,
        sentences,
        cells,
        assignments,
        restrictions,
        buildings,
        cellHistory,
        dailyStats,
        activityLog,
        loading,
        error,
        refreshAll,
        resetAllDemoData: refreshAll,
        addBuilding,
        addBlockToBuilding,
        getActiveRestrictionsForPrisoner,
        addPrisoner,
        updatePrisoner,
        deletePrisoner,
        addSentence,
        updateSentence,
        addCell,
        updateCell,
        deactivateCell,
        assignPrisonerToCell,
        releaseAssignment,
        removePrisonerFromCell,
        movePrisonerToCell,
        getCellRecommendations,
        recordRecommendationOutcome,
        submitCellAssignment,
        transferAllForMaintenance,
        bringBackMaintenancePrisoners,
        addRestriction,
        updateRestriction,
        deleteRestriction,
      }}
    >
      {children}
    </PrisonerContext.Provider>
  );
}

export function usePrisoners() {
  return useContext(PrisonerContext);
}
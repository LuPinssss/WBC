import { createContext, useContext, useState } from "react";
import {
  CURRENT_OFFICER,
  SAMPLE_CELLS,
  SAMPLE_PRISONERS,
  SAMPLE_RESTRICTIONS,
} from "./samplePrisoners";

const PrisonerContext = createContext(null);

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function emptyDailyStats() {
  return {
    date: todayKey(),
    prisonersDelta: 0,
    availableSpacesDelta: 0,
    cellsDelta: 0,
    occupiedDelta: 0,
    restrictionsDelta: 0,
    cellsEdited: 0,
    maintenanceTransfers: 0,
  };
}

function nextPrisonerId(list) {
  const highest = list.reduce(
    (max, p) => Math.max(max, Number(p.id.split("-")[2]) || 0),
    0
  );
  return `P-2026-${String(highest + 1).padStart(3, "0")}`;
}

export function getNextCaseNumber(list) {
  const highest = list.reduce((max, p) => {
    const seq = Number((p.caseNumber || "").split("-")[2]) || 0;
    return Math.max(max, seq);
  }, 0);
  return `CR-2026-${String(highest + 1).padStart(4, "0")}`;
}

function nextCellId(list) {
  const highest = list.reduce((max, c) => {
    if (!c.id.startsWith("C-")) return max;
    const seq = Number(c.id.split("-")[1]) || 0;
    return Math.max(max, seq);
  }, 100);
  return `C-${highest + 1}`;
}

function nextRestrictionId(list) {
  const highest = list.reduce((max, r) => {
    const seq = Number((r.id || "").split("-")[1]) || 0;
    return Math.max(max, seq);
  }, 0);
  return `SR-${String(highest + 1).padStart(3, "0")}`;
}

function nextAssignmentId(list) {
  const highest = list.reduce((max, a) => {
    const seq = Number((a.id || "").split("-")[1]) || 0;
    return Math.max(max, seq);
  }, 0);
  return `AS-${String(highest + 1).padStart(3, "0")}`;
}

export function isClassificationCompatible(prisonerClass, cellClass) {
  if (cellClass === "Maximum") return prisonerClass === "Maximum";
  return prisonerClass === "Minimum" || prisonerClass === "Medium";
}

function buildInitialHistory() {
  const map = {};
  SAMPLE_PRISONERS.forEach((p) => {
    const entries = [
      {
        id: `H-${p.id}-1`,
        date: p.admissionDate,
        cell: "Intake Holding",
        action: `Initial admission booking (${p.caseNumber})`,
        officer: CURRENT_OFFICER,
      },
    ];
    if (p.currentCell) {
      entries.push({
        id: `H-${p.id}-2`,
        date: p.admissionDate,
        cell: p.currentCell,
        action: `Assigned to cell ${p.currentCell}`,
        officer: CURRENT_OFFICER,
      });
    }
    map[p.id] = entries;
  });
  return map;
}

function buildInitialAssignments() {
  return SAMPLE_PRISONERS.filter((p) => p.currentCell).map((p, idx) => ({
    id: `AS-${String(idx + 1).padStart(3, "0")}`,
    prisonerId: p.id,
    fromCellId: null,
    toCellId: p.currentCell,
    type: "New",
    reason: `Initial intake placement (${p.caseNumber})`,
    status: "Approved",
    requiresApproval: p.classification === "Maximum",
    warnings: [],
    requestedBy: CURRENT_OFFICER,
    requestedAt: p.admissionDate,
    decidedBy: CURRENT_OFFICER,
    decidedAt: p.admissionDate,
    rejectionReason: "",
  }));
}

export function PrisonerProvider({ children }) {
  const [prisoners, setPrisoners] = useState(SAMPLE_PRISONERS);
  const [cells, setCells] = useState(SAMPLE_CELLS);
  const [buildings, setBuildings] = useState([]);
  const [restrictions, setRestrictions] = useState(SAMPLE_RESTRICTIONS);
  const [assignments, setAssignments] = useState(buildInitialAssignments);
  const [cellHistory, setCellHistory] = useState(buildInitialHistory);
  const [activityLog, setActivityLog] = useState([
    {
      id: "ACT-001",
      type: "System",
      message: "Shift initialized with 2 cells and 12 prisoner records.",
      officer: CURRENT_OFFICER,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    },
  ]);

  const [rawDailyStats, setRawDailyStats] = useState(emptyDailyStats);

  const dailyStats =
    rawDailyStats.date === todayKey() ? rawDailyStats : emptyDailyStats();

  function recordDelta(changes) {
    const today = todayKey();
    setRawDailyStats((prev) => {
      const base = prev.date === today ? prev : emptyDailyStats();
      return {
        ...base,
        date: today,
        ...(changes.prisonersDelta !== undefined
          ? { prisonersDelta: changes.prisonersDelta }
          : {}),
        ...(changes.availableSpacesDelta !== undefined
          ? { availableSpacesDelta: changes.availableSpacesDelta }
          : {}),
        ...(changes.cellsDelta !== undefined
          ? { cellsDelta: changes.cellsDelta }
          : {}),
        ...(changes.occupiedDelta !== undefined
          ? { occupiedDelta: changes.occupiedDelta }
          : {}),
        ...(changes.restrictionsDelta !== undefined
          ? { restrictionsDelta: changes.restrictionsDelta }
          : {}),
        ...(changes.cellsEdited !== undefined
          ? { cellsEdited: base.cellsEdited + changes.cellsEdited }
          : {}),
        ...(changes.maintenanceTransfers !== undefined
          ? { maintenanceTransfers: changes.maintenanceTransfers }
          : {}),
      };
    });
  }

  function logActivity(type, message) {
    setActivityLog((prev) => [
      {
        id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        type,
        message,
        officer: CURRENT_OFFICER,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
      ...prev.slice(0, 49),
    ]);
  }

  function appendPrisonerHistory(prisonerId, cellLabel, actionText) {
    const today = todayKey();
    setCellHistory((prev) => ({
      ...prev,
      [prisonerId]: [
        ...(prev[prisonerId] || []),
        {
          id: `H-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date: today,
          cell: cellLabel,
          action: actionText,
          officer: CURRENT_OFFICER,
        },
      ],
    }));
  }

  function computeSyncedPrisonerList(basePrisoners, updatedRestrictions) {
    const activeList = updatedRestrictions.filter((r) => r.status === "Active");
    return basePrisoners.map((p) => {
      const matches = activeList.filter(
        (r) => r.prisonerA === p.id || r.prisonerB === p.id
      );
      if (matches.length === 0) {
        return { ...p, separationFlag: false, separationNote: "" };
      }
      const summary = matches
        .map((m) => {
          const otherId = m.prisonerA === p.id ? m.prisonerB : m.prisonerA;
          return `${m.level} with ${otherId} (${m.reason})`;
        })
        .join("; ");
      return {
        ...p,
        separationFlag: true,
        separationNote: summary,
      };
    });
  }

  function syncPrisonerFlags(updatedRestrictions) {
    setPrisoners((prev) =>
      computeSyncedPrisonerList(prev, updatedRestrictions)
    );
  }

  function getActiveRestrictionsForPrisoner(prisonerId) {
    return restrictions.filter(
      (r) =>
        r.status === "Active" &&
        (r.prisonerA === prisonerId || r.prisonerB === prisonerId)
    );
  }

  // ---------- Building & Block ----------
  function addBuilding(name) {
    const clean = name.trim();
    if (!clean) return { ok: false, error: "Building name is required." };
    if (buildings.some((b) => b.name.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: "A building with this name already exists." };
    }
    setBuildings((prev) => [...prev, { name: clean, blocks: [] }]);
    logActivity("Building", `Added building "${clean}"`);
    return { ok: true };
  }

  function addBlockToBuilding(buildingName, blockName) {
    const clean = blockName.trim();
    if (!buildingName) return { ok: false, error: "Select a building first." };
    if (!clean) return { ok: false, error: "Block name is required." };
    const target = buildings.find((b) => b.name === buildingName);
    if (!target) return { ok: false, error: "Selected building not found." };
    if (target.blocks.some((bl) => bl.toLowerCase() === clean.toLowerCase())) {
      return {
        ok: false,
        error: "This block already exists in the selected building.",
      };
    }
    setBuildings((prev) =>
      prev.map((b) =>
        b.name === buildingName ? { ...b, blocks: [...b.blocks, clean] } : b
      )
    );
    logActivity(
      "Block",
      `Added block "${clean}" under building "${buildingName}"`
    );
    return { ok: true };
  }

  // ---------- Prisoner Actions ----------
  function addPrisoner(data) {
    const id = nextPrisonerId(prisoners);
    const caseNumber = data.caseNumber || getNextCaseNumber(prisoners);
    const record = {
      ...data,
      id,
      caseNumber,
      currentCell: null,
      tempMaintenanceFrom: null,
      separationFlag: false,
      separationNote: "",
    };
    setPrisoners((prev) => [...prev, record]);
    if (record.status !== "Released") {
      recordDelta({ prisonersDelta: 1 });
    }
    appendPrisonerHistory(
      id,
      "Intake Holding",
      `Initial admission booking (${caseNumber})`
    );
    logActivity(
      "Prisoner",
      `Admitted prisoner ${record.firstName} ${record.lastName} (${id})`
    );
    return record;
  }

  function updatePrisoner(id, changes) {
    const target = prisoners.find((p) => p.id === id);
    if (!target) return { ok: false, error: "Prisoner not found." };

    const wasInCustody = target.status !== "Released";
    const willBeInCustody = (changes.status ?? target.status) !== "Released";

    let nextRestrictions = restrictions;
    const releasedRestrictionNotices = [];

    if (!willBeInCustody && wasInCustody) {
      const activeRules = getActiveRestrictionsForPrisoner(id);
      if (activeRules.length > 0) {
        const affectedRuleIds = new Set(activeRules.map((r) => r.id));
        nextRestrictions = restrictions.map((r) =>
          affectedRuleIds.has(r.id) ? { ...r, status: "Inactive" } : r
        );
        setRestrictions(nextRestrictions);

        activeRules.forEach((rule) => {
          const otherId =
            rule.prisonerA === id ? rule.prisonerB : rule.prisonerA;
          const otherPrisoner = prisoners.find((p) => p.id === otherId);
          const otherLabel = otherPrisoner
            ? `${otherPrisoner.firstName} ${otherPrisoner.lastName} (${otherId})`
            : otherId;
          releasedRestrictionNotices.push({
            ruleId: rule.id,
            releasedPrisoner: `${target.firstName} ${target.lastName} (${id})`,
            pairedPrisoner: otherLabel,
          });
          logActivity(
            "Restriction",
            `Auto-deactivated restriction ${rule.id} for ${target.firstName} ${target.lastName} (${id}) and ${otherLabel} upon prisoner release`
          );
        });
      }

      if (target.currentCell) {
        removePrisonerFromCell(id, "Released from custody");
      }

      recordDelta({
        prisonersDelta: -1,
        ...(activeRules.length > 0
          ? { restrictionsDelta: -activeRules.length }
          : {}),
      });
    } else if (willBeInCustody && !wasInCustody) {
      recordDelta({ prisonersDelta: 1 });
    }

    const fieldLabels = {
      firstName: "First Name",
      lastName: "Last Name",
      dateOfBirth: "DOB",
      gender: "Gender",
      address: "Address",
      caseNumber: "Case #",
      offense: "Offense",
      sentenceYears: "Sentence",
      court: "Court",
      admissionDate: "Admission Date",
      classification: "Classification",
      status: "Status",
    };

    const changedParts = Object.entries(changes)
      .filter(([key, val]) => key in fieldLabels && target[key] !== val)
      .map(
        ([key, val]) =>
          `${fieldLabels[key]}: "${target[key] ?? "None"}" -> "${val ?? "None"}"`
      );

    setPrisoners((prev) => {
      const updated = prev.map((p) => (p.id === id ? { ...p, ...changes } : p));
      return computeSyncedPrisonerList(updated, nextRestrictions);
    });

    const detailSuffix =
      changedParts.length > 0
        ? ` (${changedParts.join(", ")})`
        : " (no field changes)";
    logActivity(
      "Prisoner",
      `Updated ${target.firstName} ${target.lastName} (${id})${detailSuffix}`
    );
    return { ok: true, releasedRestrictionNotices };
  }

  function deletePrisoner(id) {
    const target = prisoners.find((p) => p.id === id);
    if (!target) return { ok: false, error: "Prisoner not found." };

    const activeRules = getActiveRestrictionsForPrisoner(id);
    if (activeRules.length > 0) {
      return {
        ok: false,
        error: `Remove active separation restriction(s) (${activeRules
          .map((r) => r.id)
          .join(", ")}) before deleting ${target.firstName} ${
          target.lastName
        } so linked separation flags are cleared.`,
      };
    }

    const deltaUpdates = {};
    if (target.currentCell) {
      setCells((prev) =>
        prev.map((c) => {
          if (c.id !== target.currentCell) return c;
          const nextOcc = c.occupants.filter((occ) => occ !== id);
          return {
            ...c,
            occupants: nextOcc,
            status:
              c.status === "Maintenance"
                ? "Maintenance"
                : nextOcc.length >= c.capacity
                ? "Full"
                : "Available",
          };
        })
      );
      deltaUpdates.availableSpacesDelta = 1;
      deltaUpdates.occupiedDelta = -1;
    }

    if (target.status !== "Released") {
      deltaUpdates.prisonersDelta = -1;
    }

    recordDelta(deltaUpdates);
    setPrisoners((prev) => prev.filter((p) => p.id !== id));
    logActivity(
      "Prisoner",
      `Removed prisoner ${target.firstName} ${target.lastName} (${id})`
    );
    return { ok: true };
  }

  function removePrisonerFromCell(
    prisonerId,
    customReason = "Removed from cell by officer"
  ) {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    if (!prisoner || !prisoner.currentCell) return;
    const oldCellId = prisoner.currentCell;

    setCells((prev) =>
      prev.map((c) => {
        if (c.id !== oldCellId) return c;
        const nextOcc = c.occupants.filter((id) => id !== prisonerId);
        return {
          ...c,
          occupants: nextOcc,
          status:
            c.status === "Maintenance"
              ? "Maintenance"
              : nextOcc.length >= c.capacity
              ? "Full"
              : "Available",
        };
      })
    );

    setPrisoners((prev) =>
      prev.map((p) =>
        p.id === prisonerId
          ? { ...p, currentCell: null, tempMaintenanceFrom: null }
          : p
      )
    );

    recordDelta({ availableSpacesDelta: 1, occupiedDelta: -1 });
    appendPrisonerHistory(
      prisonerId,
      "Unassigned",
      `${customReason} (from ${oldCellId})`
    );
    logActivity(
      "Cell Assignment",
      `Removed ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) from ${oldCellId}`
    );
  }

  function movePrisonerToCell(
    prisonerId,
    targetCellId,
    reasonText = "Relocated due to separation restriction"
  ) {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    const destCell = cells.find((c) => c.id === targetCellId);
    if (!prisoner || !destCell)
      return { ok: false, error: "Invalid prisoner or cell." };
    if (destCell.status === "Maintenance") {
      return { ok: false, error: "Destination cell is under maintenance." };
    }
    if (destCell.occupants.length >= destCell.capacity) {
      return { ok: false, error: "Destination cell is already full." };
    }
    if (
      !isClassificationCompatible(
        prisoner.classification,
        destCell.classification
      )
    ) {
      return {
        ok: false,
        error: `${prisoner.classification} inmate cannot be placed in a ${destCell.classification} cell.`,
      };
    }

    const oldCellId = prisoner.currentCell;

    setCells((prev) =>
      prev.map((c) => {
        let nextOcc = c.occupants;
        if (c.id === oldCellId) {
          nextOcc = nextOcc.filter((id) => id !== prisonerId);
        }
        if (c.id === targetCellId && !nextOcc.includes(prisonerId)) {
          nextOcc = [...nextOcc, prisonerId];
        }
        return {
          ...c,
          occupants: nextOcc,
          status:
            c.status === "Maintenance"
              ? "Maintenance"
              : nextOcc.length >= c.capacity
              ? "Full"
              : "Available",
        };
      })
    );

    setPrisoners((prev) =>
      prev.map((p) =>
        p.id === prisonerId
          ? { ...p, currentCell: targetCellId, tempMaintenanceFrom: null }
          : p
      )
    );

    if (!oldCellId) {
      recordDelta({ availableSpacesDelta: -1, occupiedDelta: 1 });
    }

    const isRestrictionTransfer = /restriction|separated from/i.test(
      reasonText
    );
    const historyEntryText = `${reasonText}${
      oldCellId ? ` (from ${oldCellId} to ${targetCellId})` : ""
    }`;

    appendPrisonerHistory(prisonerId, targetCellId, historyEntryText);

    logActivity(
      isRestrictionTransfer ? "Restriction" : "Cell Assignment",
      isRestrictionTransfer
        ? `Transferred ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) from ${oldCellId} to ${targetCellId} due to separation restriction (${reasonText})`
        : `${
            oldCellId ? "Transferred" : "Assigned"
          } ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) to ${targetCellId}`
    );
    return { ok: true };
  }

  // ---------- Cell Assignment Validation & Recommendations ----------
  function evaluateCellForPrisoner(prisonerId, cellId) {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    const cell = cells.find((c) => c.id === cellId);
    const blockers = [];
    const warnings = [];

    if (!prisoner) {
      return {
        eligible: false,
        blockers: ["Prisoner record not found."],
        warnings: [],
        requiresApproval: false,
      };
    }
    if (!cell) {
      return {
        eligible: false,
        blockers: ["Cell record not found."],
        warnings: [],
        requiresApproval: false,
      };
    }
    if (prisoner.status === "Released") {
      blockers.push("Released inmates cannot be assigned to a cell.");
    }
    if (cell.isTempHolding) {
      blockers.push(
        "Temporary overflow holding units cannot be assigned directly."
      );
    }
    if (prisoner.currentCell === cell.id) {
      blockers.push(`${prisoner.id} is already assigned to ${cell.id}.`);
    }
    if (cell.status === "Maintenance") {
      blockers.push(
        `Cell ${cell.id} is currently under Maintenance (${
          cell.maintenanceStart || "Ongoing"
        }${cell.maintenanceEnd ? ` -> ${cell.maintenanceEnd}` : ""}).`
      );
    }
    if (cell.occupants.length >= cell.capacity) {
      blockers.push(
        `Cell ${cell.id} is at full capacity (${cell.occupants.length}/${cell.capacity}).`
      );
    }
    if (
      !isClassificationCompatible(prisoner.classification, cell.classification)
    ) {
      blockers.push(
        `Security mismatch: ${prisoner.classification} prisoner cannot be housed in a ${cell.classification} cell.`
      );
    }

    const activeRules = getActiveRestrictionsForPrisoner(prisoner.id);
    for (const occId of cell.occupants) {
      const occ = prisoners.find((p) => p.id === occId);
      const occLabel = occ ? `${occ.firstName} ${occ.lastName} (${occId})` : occId;
      for (const r of activeRules) {
        const isPair =
          (r.prisonerA === prisoner.id && r.prisonerB === occId) ||
          (r.prisonerB === prisoner.id && r.prisonerA === occId);
        if (!isPair) continue;
        if (r.level === "Mandatory") {
          blockers.push(
            `Mandatory separation restriction (${r.id}) prohibits housing with ${occLabel}: ${r.reason}`
          );
        } else {
          warnings.push(
            `Advisory separation warning (${r.id}) with current occupant ${occLabel}: ${r.reason}`
          );
        }
      }
    }

    const needsSingleCell =
      prisoner.classification === "Maximum" ||
      prisoner.status === "Isolation" ||
      activeRules.length > 0;
    const isSharedCell = !cell.isSingleCell && cell.capacity > 1;

    if (needsSingleCell && isSharedCell) {
      const reasonsList = [];
      if (prisoner.classification === "Maximum")
        reasonsList.push("Maximum security");
      if (prisoner.status === "Isolation") reasonsList.push("Isolation status");
      if (activeRules.length > 0)
        reasonsList.push("active separation restriction");
      warnings.push(
        `Single-cell housing is recommended due to ${reasonsList.join(
          " & "
        )}, but ${cell.id} is a shared ${cell.capacity}-bed cell (supervisor approval required).`
      );
    }

    const isTransfer = Boolean(prisoner.currentCell);
    const requiresApproval =
      blockers.length === 0 &&
      (prisoner.classification === "Maximum" ||
        prisoner.status === "Isolation" ||
        (needsSingleCell && isSharedCell) ||
        warnings.length > 0 ||
        isTransfer);

    return {
      eligible: blockers.length === 0,
      blockers,
      warnings,
      requiresApproval,
    };
  }

  function getEligibleCells(prisonerId) {
    return cells
      .filter((c) => !c.isTempHolding)
      .map((cell) => ({
        cell,
        ...evaluateCellForPrisoner(prisonerId, cell.id),
      }))
      .filter((entry) => entry.eligible);
  }

  function getCellRecommendations(prisonerId) {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    if (!prisoner || prisoner.status === "Released") return [];

    const activeRules = getActiveRestrictionsForPrisoner(prisoner.id);
    const needsSingleCell =
      prisoner.classification === "Maximum" ||
      prisoner.status === "Isolation" ||
      activeRules.length > 0;

    return getEligibleCells(prisonerId)
      .map(({ cell, warnings, requiresApproval }) => {
        let score = 50;
        const reasons = [];

        if (cell.classification === prisoner.classification) {
          score += 25;
          reasons.push(`Exact ${cell.classification} security match`);
        } else {
          score += 10;
          reasons.push(
            `Compatible ${cell.classification} unit for ${prisoner.classification} inmate`
          );
        }

        if (needsSingleCell) {
          if (cell.isSingleCell || cell.capacity === 1) {
            score += 30;
            reasons.push("Single-occupancy cell matches isolation/security profile");
          } else {
            score -= 15;
          }
        } else if (!cell.isSingleCell) {
          score += 10;
          reasons.push("Preserves single-occupancy units for high-risk inmates");
        }

        const freeRatio =
          cell.capacity > 0
            ? (cell.capacity - cell.occupants.length) / cell.capacity
            : 0;
        score += Math.round(freeRatio * 15);
        if (cell.occupants.length === 0) {
          reasons.push("Currently unoccupied (0 occupants)");
        } else {
          reasons.push(
            `${cell.capacity - cell.occupants.length} of ${
              cell.capacity
            } bed(s) open`
          );
        }

        if (warnings.length > 0) {
          score -= warnings.length * 12;
        }

        return {
          cellId: cell.id,
          cell,
          score: Math.max(1, Math.min(99, score)),
          reasons,
          warnings,
          requiresApproval,
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  function requestAssignment({ prisonerId, toCellId, reason }) {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    const destCell = cells.find((c) => c.id === toCellId);
    if (!prisoner || !destCell) {
      return { ok: false, error: "Select both a valid prisoner and destination cell." };
    }
    const cleanReason = (reason || "").trim();
    if (!cleanReason) {
      return { ok: false, error: "Enter a reason for this cell assignment." };
    }

    const alreadyPending = assignments.find(
      (a) => a.prisonerId === prisonerId && a.status === "Pending"
    );
    if (alreadyPending) {
      return {
        ok: false,
        error: `${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) already has a pending assignment request (${alreadyPending.id} -> ${alreadyPending.toCellId}). Approve or reject it first.`,
      };
    }

    const check = evaluateCellForPrisoner(prisonerId, toCellId);
    if (!check.eligible) {
      return { ok: false, error: check.blockers[0] };
    }

    const today = todayKey();
    const isTransfer = Boolean(prisoner.currentCell);
    const record = {
      id: nextAssignmentId(assignments),
      prisonerId,
      fromCellId: prisoner.currentCell || null,
      toCellId,
      type: isTransfer ? "Transfer" : "New",
      reason: cleanReason,
      status: check.requiresApproval ? "Pending" : "Approved",
      requiresApproval: check.requiresApproval,
      warnings: check.warnings,
      requestedBy: CURRENT_OFFICER,
      requestedAt: today,
      decidedBy: check.requiresApproval ? null : CURRENT_OFFICER,
      decidedAt: check.requiresApproval ? null : today,
      rejectionReason: "",
    };

    if (!check.requiresApproval) {
      const moveRes = movePrisonerToCell(
        prisonerId,
        toCellId,
        `${isTransfer ? "Transferred" : "Assigned"} (${record.id}): ${cleanReason}`
      );
      if (!moveRes.ok) return moveRes;
    } else {
      appendPrisonerHistory(
        prisonerId,
        toCellId,
        `Submitted assignment request ${record.id} for approval (${cleanReason})`
      );
      logActivity(
        "Cell Assignment",
        `Submitted assignment ${record.id} for ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) -> ${toCellId} (Pending approval)`
      );
    }

    setAssignments((prev) => [record, ...prev]);
    return { ok: true, record };
  }

  function approveAssignment(assignmentId) {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!target || target.status !== "Pending") {
      return { ok: false, error: "Pending assignment request not found." };
    }

    const check = evaluateCellForPrisoner(target.prisonerId, target.toCellId);
    if (!check.eligible) {
      return {
        ok: false,
        error: `Cannot approve ${target.id}: ${check.blockers[0]}`,
      };
    }

    const moveRes = movePrisonerToCell(
      target.prisonerId,
      target.toCellId,
      `Approved ${target.type.toLowerCase()} assignment (${target.id}): ${target.reason}`
    );
    if (!moveRes.ok) return moveRes;

    const today = todayKey();
    setAssignments((prev) =>
      prev.map((a) =>
        a.id === assignmentId
          ? {
              ...a,
              status: "Approved",
              decidedBy: CURRENT_OFFICER,
              decidedAt: today,
            }
          : a
      )
    );
    logActivity(
      "Cell Assignment",
      `Approved assignment ${target.id} (${target.prisonerId} -> ${target.toCellId})`
    );
    return { ok: true };
  }

  function rejectAssignment(assignmentId, rejectionReason) {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!target || target.status !== "Pending") {
      return { ok: false, error: "Pending assignment request not found." };
    }
    const clean = (rejectionReason || "").trim();
    if (!clean) {
      return { ok: false, error: "Provide a rejection reason." };
    }

    const today = todayKey();
    setAssignments((prev) =>
      prev.map((a) =>
        a.id === assignmentId
          ? {
              ...a,
              status: "Rejected",
              decidedBy: CURRENT_OFFICER,
              decidedAt: today,
              rejectionReason: clean,
            }
          : a
      )
    );
    appendPrisonerHistory(
      target.prisonerId,
      target.toCellId,
      `Assignment request ${target.id} rejected: ${clean}`
    );
    logActivity(
      "Cell Assignment",
      `Rejected assignment ${target.id} (${target.prisonerId} -> ${target.toCellId}): ${clean}`
    );
    return { ok: true };
  }

  // ---------- Cell Actions ----------
  function addCell(data) {
    const id = nextCellId(cells);
    const capacity = data.isSingleCell ? 1 : Number(data.capacity);
    const isMaint = data.status === "Maintenance";
    const record = {
      id,
      name: data.name.trim(),
      building: data.building,
      block: data.block,
      classification: data.classification,
      capacity,
      isSingleCell: Boolean(data.isSingleCell),
      status: data.status || "Available",
      maintenanceStart: isMaint ? data.maintenanceStart : "",
      maintenanceEnd: isMaint ? data.maintenanceEnd : "",
      occupants: [],
    };
    setCells((prev) => [...prev, record]);
    recordDelta({
      cellsDelta: 1,
      availableSpacesDelta: isMaint ? 0 : capacity,
    });
    logActivity("Cell", `Created cell ${record.name} (${id}) • Cap: ${capacity}`);
    return record;
  }

  function updateCell(id, changes) {
    const target = cells.find((c) => c.id === id);
    if (!target) return { ok: false, error: "Cell not found." };

    const nextCap = changes.isSingleCell
      ? 1
      : Number(changes.capacity ?? target.capacity);
    if (nextCap < target.occupants.length) {
      return {
        ok: false,
        error: `Capacity (${nextCap}) cannot be lowered below current occupants (${target.occupants.length}). Transfer prisoners out first.`,
      };
    }

    if (changes.status === "Maintenance" && target.occupants.length > 0) {
      return {
        ok: false,
        needsMaintenanceTransfer: true,
        error: `Cell ${id} still has ${target.occupants.length} occupant(s). Transfer all prisoners temporarily before activating Maintenance.`,
      };
    }

    const computedStatus =
      changes.status === "Maintenance"
        ? "Maintenance"
        : target.occupants.length >= nextCap
        ? "Full"
        : "Available";

    const prevFree =
      target.status === "Maintenance"
        ? 0
        : Math.max(0, target.capacity - target.occupants.length);
    const nextFree =
      computedStatus === "Maintenance"
        ? 0
        : Math.max(0, nextCap - target.occupants.length);

    setCells((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              ...changes,
              capacity: nextCap,
              status: computedStatus,
              maintenanceStart:
                computedStatus === "Maintenance"
                  ? changes.maintenanceStart ?? c.maintenanceStart
                  : "",
              maintenanceEnd:
                computedStatus === "Maintenance"
                  ? changes.maintenanceEnd ?? c.maintenanceEnd
                  : "",
            }
          : c
      )
    );
    const diff = nextFree - prevFree;
    recordDelta({
      cellsEdited: 1,
      ...(diff !== 0 ? { availableSpacesDelta: diff } : {}),
    });
    logActivity(
      "Cell",
      `Updated cell ${target.name} (${id}) • Status: ${computedStatus}`
    );
    return { ok: true };
  }

  function transferAllForMaintenance(
    sourceCellId,
    maintenanceStart,
    maintenanceEnd,
    pendingEdits = {}
  ) {
    const source = cells.find((c) => c.id === sourceCellId);
    if (!source) return { ok: false, error: "Source cell not found." };

    let workingCells = cells.map((c) => ({ ...c, occupants: [...c.occupants] }));
    const movingIds = [...source.occupants];
    const moves = [];
    let movedToTempCount = 0;

    for (const pid of movingIds) {
      const prisoner = prisoners.find((p) => p.id === pid);
      if (!prisoner) continue;

      const candidates = workingCells
        .filter(
          (c) =>
            c.id !== sourceCellId &&
            c.status !== "Maintenance" &&
            c.occupants.length < c.capacity &&
            isClassificationCompatible(
              prisoner.classification,
              c.classification
            ) &&
            !c.occupants.some((occId) =>
              restrictions.some(
                (r) =>
                  r.status === "Active" &&
                  r.level === "Mandatory" &&
                  ((r.prisonerA === pid && r.prisonerB === occId) ||
                    (r.prisonerB === pid && r.prisonerA === occId))
              )
            )
        )
        .sort((a, b) => a.occupants.length - b.occupants.length);

      let dest = candidates[0];
      if (!dest) {
        const tempId = `TEMP-${sourceCellId}-${moves.length + 1}`;
        dest = {
          id: tempId,
          name: `Temporary Holding (${source.name})`,
          building: source.building || "Temporary Annex",
          block: source.block || "Overflow",
          classification: prisoner.classification,
          capacity: 1,
          isSingleCell: true,
          status: "Available",
          maintenanceStart: "",
          maintenanceEnd: "",
          occupants: [],
          isTempHolding: true,
        };
        workingCells.push(dest);
        movedToTempCount += 1;
      }

      dest.occupants.push(pid);
      dest.status = dest.occupants.length >= dest.capacity ? "Full" : "Available";
      moves.push({ prisonerId: pid, toCellId: dest.id });
    }

    workingCells = workingCells.map((c) =>
      c.id === sourceCellId
        ? {
            ...c,
            ...pendingEdits,
            occupants: [],
            status: "Maintenance",
            maintenanceStart: maintenanceStart || todayKey(),
            maintenanceEnd: maintenanceEnd || "",
          }
        : c
    );

    setCells(workingCells);
    setPrisoners((prev) =>
      prev.map((p) => {
        const move = moves.find((m) => m.prisonerId === p.id);
        if (!move) return p;
        return {
          ...p,
          currentCell: move.toCellId,
          tempMaintenanceFrom: sourceCellId,
        };
      })
    );

    moves.forEach((m) => {
      appendPrisonerHistory(
        m.prisonerId,
        m.toCellId,
        `Temporary maintenance transfer from ${sourceCellId} to ${m.toCellId}`
      );
    });

    const netSpaceLoss = -(
      source.capacity -
      (moves.length - movedToTempCount)
    );
    recordDelta({
      cellsEdited: 1,
      availableSpacesDelta: netSpaceLoss,
      occupiedDelta: -moves.length,
      maintenanceTransfers: moves.length,
    });
    logActivity(
      "Maintenance",
      `Set ${sourceCellId} to Maintenance (${maintenanceStart} to ${maintenanceEnd}) and transferred ${moves.length} prisoner(s)`
    );
    return { ok: true, moves };
  }

  function bringBackMaintenancePrisoners(targetCellId) {
    const targetCell = cells.find((c) => c.id === targetCellId);
    if (!targetCell) return { ok: false, error: "Cell not found." };

    const displaced = prisoners.filter(
      (p) => p.tempMaintenanceFrom === targetCellId
    );
    const availableSlots = targetCell.capacity - targetCell.occupants.length;
    const returning = displaced.slice(0, Math.max(0, availableSlots));
    const returningIds = returning.map((p) => p.id);

    let updatedCells = cells.map((c) => {
      if (c.id === targetCellId) {
        const merged = Array.from(new Set([...c.occupants, ...returningIds]));
        return {
          ...c,
          occupants: merged,
          status: merged.length >= c.capacity ? "Full" : "Available",
          maintenanceStart: "",
          maintenanceEnd: "",
        };
      }
      const nextOcc = c.occupants.filter((id) => !returningIds.includes(id));
      return {
        ...c,
        occupants: nextOcc,
        status:
          c.status === "Maintenance"
            ? "Maintenance"
            : nextOcc.length >= c.capacity
            ? "Full"
            : "Available",
      };
    });

    updatedCells = updatedCells.filter(
      (c) => !(c.isTempHolding && c.occupants.length === 0)
    );

    setCells(updatedCells);
    setPrisoners((prev) =>
      prev.map((p) =>
        returningIds.includes(p.id)
          ? { ...p, currentCell: targetCellId, tempMaintenanceFrom: null }
          : p
      )
    );

    returningIds.forEach((pid) => {
      appendPrisonerHistory(
        pid,
        targetCellId,
        `Returned to ${targetCellId} after maintenance completion`
      );
    });

    const netFreedSpaces = Math.max(
      0,
      targetCell.capacity - returningIds.length
    );
    recordDelta({
      availableSpacesDelta:
        netFreedSpaces > 0 ? netFreedSpaces : targetCell.capacity,
      ...(returningIds.length > 0 ? { occupiedDelta: returningIds.length } : {}),
    });
    logActivity(
      "Maintenance",
      `Completed maintenance on ${targetCellId} and returned ${returningIds.length} prisoner(s)`
    );
    return { ok: true, returnedCount: returningIds.length };
  }

  // ---------- Separation Restrictions ----------
  function addRestriction(data) {
    const a = data.prisonerA;
    const b = data.prisonerB;
    if (!a || !b || a === b) {
      return { ok: false, error: "Select two different prisoners." };
    }
    const duplicatePair = restrictions.find(
      (r) =>
        r.status === "Active" &&
        ((r.prisonerA === a && r.prisonerB === b) ||
          (r.prisonerA === b && r.prisonerB === a))
    );
    if (duplicatePair) {
      return {
        ok: false,
        error: `An active restriction (${duplicatePair.id}) already exists between ${a} and ${b}.`,
      };
    }

    const record = {
      id: nextRestrictionId(restrictions),
      prisonerA: a,
      prisonerB: b,
      level: data.level || "Mandatory",
      reason: data.reason.trim(),
      status: "Active",
      dateRecorded: todayKey(),
      recordedBy: CURRENT_OFFICER,
    };
    const nextList = [record, ...restrictions];
    setRestrictions(nextList);
    syncPrisonerFlags(nextList);
    recordDelta({ restrictionsDelta: 1 });
    logActivity(
      "Restriction",
      `Recorded ${record.level} restriction ${record.id} between ${a} and ${b}`
    );

    const sharedCell = cells.find(
      (c) => c.occupants.includes(a) && c.occupants.includes(b)
    );

    return { ok: true, record, sharedCell: sharedCell || null };
  }

  function updateRestriction(id, changes) {
    const target = restrictions.find((r) => r.id === id);
    const nextList = restrictions.map((r) =>
      r.id === id ? { ...r, ...changes } : r
    );
    setRestrictions(nextList);
    syncPrisonerFlags(nextList);

    if (target && changes.status && changes.status !== target.status) {
      recordDelta({
        restrictionsDelta: changes.status === "Active" ? 1 : -1,
      });
    }

    logActivity("Restriction", `Updated restriction ${id}`);
    return { ok: true };
  }

  function deleteRestriction(id) {
    const target = restrictions.find((r) => r.id === id);
    const nextList = restrictions.filter((r) => r.id !== id);
    setRestrictions(nextList);
    syncPrisonerFlags(nextList);
    if (target && target.status === "Active") {
      recordDelta({ restrictionsDelta: -1 });
    }
    logActivity("Restriction", `Removed restriction ${id}`);
    return { ok: true };
  }

  function resetAllDemoData() {
    setPrisoners(SAMPLE_PRISONERS);
    setCells(SAMPLE_CELLS);
    setBuildings([]);
    setRestrictions(SAMPLE_RESTRICTIONS);
    setAssignments(buildInitialAssignments());
    setCellHistory(buildInitialHistory());
    setRawDailyStats(emptyDailyStats());
    logActivity("System", "Reset simulation data to initial baseline");
  }

  const pendingApprovals = assignments.filter(
    (a) => a.status === "Pending"
  ).length;

  return (
    <PrisonerContext.Provider
      value={{
        currentOfficer: CURRENT_OFFICER,
        prisoners,
        cells,
        buildings,
        restrictions,
        assignments,
        pendingApprovals,
        cellHistory,
        activityLog,
        dailyStats,
        addBuilding,
        addBlockToBuilding,
        addPrisoner,
        updatePrisoner,
        deletePrisoner,
        removePrisonerFromCell,
        movePrisonerToCell,
        evaluateCellForPrisoner,
        getEligibleCells,
        getCellRecommendations,
        requestAssignment,
        approveAssignment,
        rejectAssignment,
        addCell,
        updateCell,
        transferAllForMaintenance,
        bringBackMaintenancePrisoners,
        addRestriction,
        updateRestriction,
        deleteRestriction,
        getActiveRestrictionsForPrisoner,
        resetAllDemoData,
      }}
    >
      {children}
    </PrisonerContext.Provider>
  );
}

export function usePrisoners() {
  return useContext(PrisonerContext);
}
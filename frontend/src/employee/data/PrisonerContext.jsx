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

export function PrisonerProvider({ children }) {
  const [prisoners, setPrisoners] = useState(SAMPLE_PRISONERS);
  const [cells, setCells] = useState(SAMPLE_CELLS);
  const [buildings, setBuildings] = useState([]);
  const [restrictions, setRestrictions] = useState(SAMPLE_RESTRICTIONS);
  const [cellHistory, setCellHistory] = useState(buildInitialHistory);
  const [activityLog, setActivityLog] = useState([
    {
      id: "ACT-001",
      type: "System",
      message: "Shift initialized with 2 cells and 12 prisoner records.",
      officer: CURRENT_OFFICER,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);

  const [rawDailyStats, setRawDailyStats] = useState(emptyDailyStats);

  // Automatically resets daily deltas whenever the calendar date rolls over
  const dailyStats =
    rawDailyStats.date === todayKey() ? rawDailyStats : emptyDailyStats();

  // Records the latest change (+N or -N) on each affected counter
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
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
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

  function syncPrisonerFlags(updatedRestrictions) {
    const activeList = updatedRestrictions.filter((r) => r.status === "Active");
    setPrisoners((prev) =>
      prev.map((p) => {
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
      })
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
      return { ok: false, error: "This block already exists in the selected building." };
    }
    setBuildings((prev) =>
      prev.map((b) =>
        b.name === buildingName ? { ...b, blocks: [...b.blocks, clean] } : b
      )
    );
    logActivity("Block", `Added block "${clean}" under building "${buildingName}"`);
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
    appendPrisonerHistory(id, "Intake Holding", `Initial admission booking (${caseNumber})`);
    logActivity("Prisoner", `Admitted prisoner ${record.firstName} ${record.lastName} (${id})`);
    return record;
  }

  function updatePrisoner(id, changes) {
    const target = prisoners.find((p) => p.id === id);
    if (!target) return { ok: false, error: "Prisoner not found." };

    const wasInCustody = target.status !== "Released";
    const willBeInCustody = (changes.status ?? target.status) !== "Released";

    if (!willBeInCustody && wasInCustody) {
      const activeRules = getActiveRestrictionsForPrisoner(id);
      if (activeRules.length > 0) {
        return {
          ok: false,
          error: `Cannot set ${target.firstName} ${target.lastName} to Released while ${activeRules.length} active separation restriction(s) exist. Remove those restrictions first.`,
        };
      }
      if (target.currentCell) {
        removePrisonerFromCell(id, "Released from custody");
      }
      recordDelta({ prisonersDelta: -1 });
    } else if (willBeInCustody && !wasInCustody) {
      recordDelta({ prisonersDelta: 1 });
    }

    setPrisoners((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...changes } : p))
    );
    logActivity("Prisoner", `Updated record for ${target.firstName} ${target.lastName} (${id})`);
    return { ok: true };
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
          .join(", ")}) before deleting ${target.firstName} ${target.lastName} so linked separation flags are cleared.`,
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
    logActivity("Prisoner", `Removed prisoner ${target.firstName} ${target.lastName} (${id})`);
    return { ok: true };
  }

  function removePrisonerFromCell(prisonerId, customReason = "Removed from cell by officer") {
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
    appendPrisonerHistory(prisonerId, "Unassigned", `${customReason} (from ${oldCellId})`);
    logActivity(
      "Cell Assignment",
      `Removed ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) from ${oldCellId}`
    );
  }

  function movePrisonerToCell(prisonerId, targetCellId, reasonText = "Relocated due to separation restriction") {
    const prisoner = prisoners.find((p) => p.id === prisonerId);
    const destCell = cells.find((c) => c.id === targetCellId);
    if (!prisoner || !destCell) return { ok: false, error: "Invalid prisoner or cell." };
    if (destCell.status === "Maintenance") {
      return { ok: false, error: "Destination cell is under maintenance." };
    }
    if (destCell.occupants.length >= destCell.capacity) {
      return { ok: false, error: "Destination cell is already full." };
    }
    if (!isClassificationCompatible(prisoner.classification, destCell.classification)) {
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

    appendPrisonerHistory(
      prisonerId,
      targetCellId,
      `${reasonText}${oldCellId ? ` (from ${oldCellId} to ${targetCellId})` : ""}`
    );
    logActivity(
      "Cell Assignment",
      `Relocated ${prisoner.firstName} ${prisoner.lastName} (${prisonerId}) to ${targetCellId}`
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

    const nextCap = changes.isSingleCell ? 1 : Number(changes.capacity ?? target.capacity);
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
                  ? (changes.maintenanceStart ?? c.maintenanceStart)
                  : "",
              maintenanceEnd:
                computedStatus === "Maintenance"
                  ? (changes.maintenanceEnd ?? c.maintenanceEnd)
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
    logActivity("Cell", `Updated cell ${target.name} (${id}) • Status: ${computedStatus}`);
    return { ok: true };
  }

  function transferAllForMaintenance(sourceCellId, maintenanceStart, maintenanceEnd, pendingEdits = {}) {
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
            isClassificationCompatible(prisoner.classification, c.classification) &&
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

    const netSpaceLoss = -(source.capacity - (moves.length - movedToTempCount));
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

    const netFreedSpaces = Math.max(0, targetCell.capacity - returningIds.length);
    recordDelta({
      availableSpacesDelta: netFreedSpaces > 0 ? netFreedSpaces : targetCell.capacity,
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
    setCellHistory(buildInitialHistory());
    setRawDailyStats(emptyDailyStats());
    logActivity("System", "Reset simulation data to initial baseline");
  }

  return (
    <PrisonerContext.Provider
      value={{
        currentOfficer: CURRENT_OFFICER,
        prisoners,
        cells,
        buildings,
        restrictions,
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
import { createContext, useContext, useState } from "react";
import { SAMPLE_PRISONERS } from "./samplePrisoners";

const PrisonerContext = createContext(null);

function nextId(list) {
  const highest = list.reduce(
    (max, p) => Math.max(max, Number(p.id.split("-")[2]) || 0),
    0
  );
  return `P-2026-${String(highest + 1).padStart(3, "0")}`;
}

export function getNextCaseNumber(list) {
  const highest = list.reduce((max, p) => {
    const parts = (p.caseNumber || "").split("-");
    const seq = Number(parts[2]) || 0;
    return Math.max(max, seq);
  }, 0);
  return `CR-2026-${String(highest + 1).padStart(4, "0")}`;
}

export function PrisonerProvider({ children }) {
  const [prisoners, setPrisoners] = useState(SAMPLE_PRISONERS);

  function addPrisoner(data) {
    const record = {
      ...data,
      id: nextId(prisoners),
      caseNumber: data.caseNumber || getNextCaseNumber(prisoners),
      currentCell: null,
    };
    setPrisoners((prev) => [...prev, record]);
    return record;
  }

  function updatePrisoner(id, changes) {
    setPrisoners((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...changes } : p))
    );
  }

  function deletePrisoner(id) {
    setPrisoners((prev) => prev.filter((p) => p.id !== id));
  }

  function resetPrisoners() {
    setPrisoners(SAMPLE_PRISONERS);
  }

  return (
    <PrisonerContext.Provider
      value={{
        prisoners,
        addPrisoner,
        updatePrisoner,
        deletePrisoner,
        resetPrisoners,
      }}
    >
      {children}
    </PrisonerContext.Provider>
  );
}

export function usePrisoners() {
  return useContext(PrisonerContext);
}
export const CURRENT_OFFICER = "Luke Mak San Liclic";

export const OFFENSE_CLASSIFICATION_MAP = {
  "Theft": "Minimum",
  "Vandalism": "Minimum",
  "Forgery": "Minimum",
  "Fraud": "Minimum",
  "Embezzlement": "Minimum",
  "Assault": "Medium",
  "Aggravated assault": "Medium",
  "Burglary": "Medium",
  "Drug trafficking": "Medium",
  "Extortion": "Medium",
  "Illegal possession of firearms": "Medium",
  "Armed robbery": "Maximum",
  "Arson": "Maximum",
  "Homicide": "Maximum",
  "Kidnapping": "Maximum",
  "Manslaughter": "Maximum",
};

export const CASE_OFFENSES = Object.keys(OFFENSE_CLASSIFICATION_MAP).sort((a, b) =>
  a.localeCompare(b)
);

export const MAX_SECURITY_OFFENSES = Object.entries(OFFENSE_CLASSIFICATION_MAP)
  .filter(([, level]) => level === "Maximum")
  .map(([offense]) => offense);

export const SAMPLE_CELLS = [
  {
    id: "C-101",
    name: "Max Wing Alpha 1",
    building: "",
    block: "",
    classification: "Maximum",
    capacity: 2,
    isSingleCell: false,
    status: "Available",
    maintenanceStart: "",
    maintenanceEnd: "",
    occupants: ["P-2026-001"],
  },
  {
    id: "C-102",
    name: "General Unit Beta 2",
    building: "",
    block: "",
    classification: "Medium",
    capacity: 4,
    isSingleCell: false,
    status: "Available",
    maintenanceStart: "",
    maintenanceEnd: "",
    occupants: ["P-2026-002", "P-2026-005"],
  },
];

export const SAMPLE_PRISONERS = [
  { id: "P-2026-001", firstName: "Marcus",  lastName: "Hale",      dateOfBirth: "1988-03-14", gender: "Male",   classification: "Maximum", status: "Active",    currentCell: "C-101", tempMaintenanceFrom: null, admissionDate: "2026-11-10", caseNumber: "CR-2026-0412", offense: "Armed robbery",      sentenceYears: 12, separationFlag: true,  separationNote: "Rival of P-2026-004" },
  { id: "P-2026-002", firstName: "Daniel",  lastName: "Reyes",     dateOfBirth: "1991-07-02", gender: "Male",   classification: "Medium",  status: "Active",    currentCell: "C-102", tempMaintenanceFrom: null, admissionDate: "2026-11-06", caseNumber: "CR-2026-0398", offense: "Burglary",           sentenceYears: 5,  separationFlag: false, separationNote: "" },
  { id: "P-2026-003", firstName: "Anton",   lastName: "Petrov",    dateOfBirth: "1979-12-21", gender: "Male",   classification: "Maximum", status: "Isolation", currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-10-29", caseNumber: "CR-2026-0361", offense: "Homicide",           sentenceYears: 20, separationFlag: false, separationNote: "" },
  { id: "P-2026-004", firstName: "Jerome",  lastName: "Bishop",    dateOfBirth: "1985-05-30", gender: "Male",   classification: "Maximum", status: "Active",    currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-10-22", caseNumber: "CR-2026-0340", offense: "Kidnapping",         sentenceYears: 15, separationFlag: true,  separationNote: "Rival of P-2026-001" },
  { id: "P-2026-005", firstName: "Luis",    lastName: "Navarro",   dateOfBirth: "1995-09-09", gender: "Male",   classification: "Minimum", status: "Active",    currentCell: "C-102", tempMaintenanceFrom: null, admissionDate: "2026-10-15", caseNumber: "CR-2026-0322", offense: "Theft",              sentenceYears: 2,  separationFlag: false, separationNote: "" },
  { id: "P-2026-006", firstName: "Samuel",  lastName: "Okafor",    dateOfBirth: "1990-01-17", gender: "Male",   classification: "Medium",  status: "Medical",   currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-09-30", caseNumber: "CR-2026-0290", offense: "Fraud",              sentenceYears: 4,  separationFlag: false, separationNote: "" },
  { id: "P-2026-007", firstName: "Elena",   lastName: "Marsh",     dateOfBirth: "1993-11-25", gender: "Female", classification: "Medium",  status: "Active",    currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-09-18", caseNumber: "CR-2026-0271", offense: "Embezzlement",       sentenceYears: 6,  separationFlag: false, separationNote: "" },
  { id: "P-2026-008", firstName: "Naomi",   lastName: "Castillo",  dateOfBirth: "1987-04-04", gender: "Female", classification: "Maximum", status: "Active",    currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-09-02", caseNumber: "CR-2026-0245", offense: "Manslaughter",       sentenceYears: 14, separationFlag: false, separationNote: "" },
  { id: "P-2026-009", firstName: "Victor",  lastName: "Lindqvist", dateOfBirth: "1982-08-12", gender: "Male",   classification: "Minimum", status: "Released",  currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-06-20", caseNumber: "CR-2026-0150", offense: "Vandalism",          sentenceYears: 1,  separationFlag: false, separationNote: "" },
  { id: "P-2026-010", firstName: "Ahmed",   lastName: "Rahman",    dateOfBirth: "1994-02-28", gender: "Male",   classification: "Medium",  status: "Active",    currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-08-11", caseNumber: "CR-2026-0201", offense: "Drug trafficking",   sentenceYears: 7,  separationFlag: false, separationNote: "" },
  { id: "P-2026-011", firstName: "Grace",   lastName: "Whitfield", dateOfBirth: "1989-06-19", gender: "Female", classification: "Minimum", status: "Active",    currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-07-27", caseNumber: "CR-2026-0188", offense: "Forgery",            sentenceYears: 3,  separationFlag: false, separationNote: "" },
  { id: "P-2026-012", firstName: "Tomas",   lastName: "Ibarra",    dateOfBirth: "1976-10-03", gender: "Male",   classification: "Maximum", status: "Isolation", currentCell: null,    tempMaintenanceFrom: null, admissionDate: "2026-07-05", caseNumber: "CR-2026-0160", offense: "Arson",              sentenceYears: 18, separationFlag: false, separationNote: "" },
];

export const SAMPLE_RESTRICTIONS = [
  {
    id: "SR-001",
    prisonerA: "P-2026-001",
    prisonerB: "P-2026-004",
    level: "Mandatory",
    reason: "Known gang rivalry and violent altercation prior to custody",
    status: "Active",
    dateRecorded: "2026-11-10",
    recordedBy: CURRENT_OFFICER,
  },
];
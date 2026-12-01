export const MAX_VISITORS_PER_BOOKING = 3;

export const VISITATION_SLOT_WINDOWS = [
  {
    id: "MORNING_1",
    label: "08:00 - 09:30 (Morning)",
    shortLabel: "8:00 – 9:30 AM",
    period: "Morning",
    start: "08:00",
    end: "09:30",
    startTime: "08:00:00",
    endTime: "09:30:00",
    maxSlots: 10,
  },
  {
    id: "MORNING_2",
    label: "09:45 - 11:15 (Morning)",
    shortLabel: "9:45 – 11:15 AM",
    period: "Morning",
    start: "09:45",
    end: "11:15",
    startTime: "09:45:00",
    endTime: "11:15:00",
    maxSlots: 10,
  },
  {
    id: "AFTERNOON_1",
    label: "13:00 - 14:30 (Afternoon)",
    shortLabel: "1:00 – 2:30 PM",
    period: "Afternoon",
    start: "13:00",
    end: "14:30",
    startTime: "13:00:00",
    endTime: "14:30:00",
    maxSlots: 6,
  },
  {
    id: "EVENING_1",
    label: "15:00 - 16:30 (Late Afternoon)",
    shortLabel: "3:00 – 4:30 PM",
    period: "Late Afternoon",
    start: "15:00",
    end: "16:30",
    startTime: "15:00:00",
    endTime: "16:30:00",
    maxSlots: 4,
  },
  {
    id: "NIGHT_1",
    label: "17:00 - 18:30 (Near Night)",
    shortLabel: "5:00 – 6:30 PM",
    period: "Near Night",
    start: "17:00",
    end: "18:30",
    startTime: "17:00:00",
    endTime: "18:30:00",
    maxSlots: 3,
  },
];

export function parseTimeToMinutes(timeStr = "") {
  const parts = String(timeStr || "").trim().split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1] || 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function getSlotRuleForTime(startTime = "") {
  const mins = parseTimeToMinutes(startTime);
  if (mins === null) return VISITATION_SLOT_WINDOWS[0];
  if (mins < 9 * 60 + 30) return VISITATION_SLOT_WINDOWS[0];
  if (mins < 12 * 60) return VISITATION_SLOT_WINDOWS[1];
  if (mins < 15 * 60) return VISITATION_SLOT_WINDOWS[2];
  if (mins < 17 * 60) return VISITATION_SLOT_WINDOWS[3];
  return VISITATION_SLOT_WINDOWS[4];
}

export function formatSlotTimeLabel(startTime = "", endTime = "") {
  const startHm = String(startTime || "").slice(0, 5);
  const endHm = String(endTime || "").slice(0, 5);
  const matched = VISITATION_SLOT_WINDOWS.find(
    (w) => w.start === startHm && (!endHm || w.end === endHm)
  );
  if (matched) return matched.shortLabel;
  if (startHm && endHm) return `${startHm} – ${endHm}`;
  return startHm || "Scheduled slot";
}

export function getPhilippineDateIso(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    const utcMs = date.getTime() + 8 * 60 * 60 * 1000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }
}

export function getPhilippineMinutesNow(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Manila",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    const ph = new Date(date.getTime() + 8 * 60 * 60 * 1000);
    return ph.getUTCHours() * 60 + ph.getUTCMinutes();
  }
}

export function parseVisitorCountFromPurpose(purpose = "") {
  const match = String(purpose || "").match(/\((\d+)\s+visitors?\)/i);
  if (!match) return null;
  const count = Number(match[1]);
  if (!Number.isFinite(count) || count < 1) return null;
  return Math.min(MAX_VISITORS_PER_BOOKING, Math.round(count));
}

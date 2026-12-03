const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "token",
  "resettoken",
  "accesstoken",
  "jwt",
  "valididnumber",
  "encryptedvalididnumber",
  "secret",
]);

const FIELD_LABELS = {
  firstName: "First Name",
  lastName: "Last Name",
  fullName: "Full Name",
  email: "Email",
  contactNumber: "Contact Number",
  validIDType: "ID Type",
  validIDNumberMasked: "ID Number",
  relationshipToPrisoner: "Relationship",
  status: "Status",
  roleName: "Role",
  roleID: "Role ID",
  isActive: "Account Status",
  verificationStatus: "Verification Status",
  appointmentDate: "Appointment Date",
  startTime: "Start Time",
  endTime: "End Time",
  purpose: "Purpose",
  approvedByUserID: "Reviewer User ID",
  approvedAt: "Reviewed At",
  checkInTime: "Check-In Time",
  checkOutTime: "Check-Out Time",
  reason: "Reason",
  remarks: "Remarks",
  cellID: "Cell ID",
  prisonerID: "Prisoner ID",
  releasedAt: "Released At",
  assignedAt: "Assigned At",
};

function toLabel(key) {
  if (!key) return "Field";
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const camel = key.charAt(0).toLowerCase() + key.slice(1);
  if (FIELD_LABELS[camel]) return FIELD_LABELS[camel];
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function formatScalar(val, key = "") {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") {
    if (key.toLowerCase() === "isactive") return val ? "Active" : "Inactive";
    return val ? "Yes" : "No";
  }
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toLocaleString();
  }
  if (typeof val === "object") return "[details]";
  return String(val);
}

function redactIfSensitive(key, val) {
  if (SENSITIVE_KEYS.has(String(key || "").toLowerCase())) return "[redacted]";
  return formatScalar(val, key);
}

function isEmptyJsonText(trimmed) {
  return trimmed === "{}" || trimmed === "[]" || trimmed === "null";
}

function formatObjectChanges(oldObj, newObj) {
  const keys = Array.from(
    new Set([
      ...Object.keys(oldObj || {}),
      ...Object.keys(newObj || {}),
    ])
  ).filter((k) => !SENSITIVE_KEYS.has(k.toLowerCase()));

  const parts = [];
  for (const k of keys) {
    const hasOld = oldObj && Object.prototype.hasOwnProperty.call(oldObj, k);
    const hasNew = newObj && Object.prototype.hasOwnProperty.call(newObj, k);
    const oldVal = hasOld ? redactIfSensitive(k, oldObj[k]) : null;
    const newVal = hasNew ? redactIfSensitive(k, newObj[k]) : null;

    if (hasOld && hasNew) {
      if (oldVal !== newVal) {
        parts.push(`${toLabel(k)}: ${oldVal} → ${newVal}`);
      }
    } else if (hasNew && newVal !== "—") {
      parts.push(`${toLabel(k)}: ${newVal}`);
    } else if (hasOld && oldVal !== "—") {
      parts.push(`${toLabel(k)}: ${oldVal}`);
    }
  }
  return parts;
}

/**
 * Formats AuditLog descriptions (including serialized JSON, empty {}, or malformed text)
 * into clean, human-readable summaries without exposing sensitive values.
 */
export function formatAuditDescription(rawDescription, action = "", entityName = "") {
  if (rawDescription === null || rawDescription === undefined) {
    return "No additional details available";
  }

  let parsed = null;

  if (typeof rawDescription === "object") {
    parsed = rawDescription;
  } else {
    const text = String(rawDescription).trim();
    if (!text || isEmptyJsonText(text)) {
      return "No additional details available";
    }

    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        parsed = JSON.parse(text);
      } catch {
        // Malformed or incomplete JSON: show sanitized fallback without raw braces
        const stripped = text.replace(/[{}[\]"]+/g, " ").replace(/\s+/g, " ").trim();
        return stripped || "No additional details available";
      }
    } else {
      return text;
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return String(parsed ?? "").trim() || "No additional details available";
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return "No additional details available";
    return parsed
      .map((item) =>
        typeof item === "object"
          ? formatAuditDescription(item, action, entityName)
          : String(item)
      )
      .join("; ");
  }

  const keys = Object.keys(parsed);
  if (keys.length === 0) {
    return "No additional details available";
  }

  // Case 1: { oldStatus, newStatus, reason?, activatedAccount? }
  if ("oldStatus" in parsed || "newStatus" in parsed) {
    const oldS = parsed.oldStatus || "Previous";
    const newS = parsed.newStatus || "Updated";
    const segs = [`Changed status from ${oldS} to ${newS}`];
    if (parsed.reason) segs.push(`Reason: ${parsed.reason}`);
    if (parsed.activatedAccount) segs.push("Account activated");
    return segs.join(" · ");
  }

  // Case 2: { old, new }
  if ("old" in parsed && "new" in parsed) {
    return `Changed status from ${formatScalar(parsed.old)} to ${formatScalar(parsed.new)}`;
  }

  // Case 3: { oldValues, newValues } (appointments, profile updates, visitor edits)
  if ("oldValues" in parsed || "newValues" in parsed) {
    const oldVals = parsed.oldValues && typeof parsed.oldValues === "object" ? parsed.oldValues : {};
    const newVals = parsed.newValues && typeof parsed.newValues === "object" ? parsed.newValues : {};
    const changes = formatObjectChanges(oldVals, newVals);
    const act = String(action || "").toUpperCase();

    let prefix = "";
    if (act === "PROFILE_UPDATE_REQUEST") prefix = "Requested profile update";
    else if (act === "PROFILE_UPDATE_APPROVED") prefix = "Approved profile update";
    else if (act === "PROFILE_UPDATE_REJECTED") prefix = "Rejected profile update";
    else if (act === "APPROVE") prefix = "Approved record";
    else if (act === "REJECT") prefix = "Rejected record";
    else if (act === "CHECK_IN") prefix = "Checked in visitor";
    else if (act === "CHECK_OUT") prefix = "Checked out visitor";
    else if (act === "UPDATE_PROFILE") prefix = "Updated personal profile";

    const extraReason = parsed.reason ? `Reason: ${parsed.reason}` : "";
    const detail = changes.length > 0 ? changes.join(" · ") : "";
    const combined = [prefix, detail, extraReason].filter(Boolean).join(" — ");
    return combined || "No additional details available";
  }

  // Case 4: { action, name } or { status }
  if (parsed.action && parsed.name) {
    const target = entityName ? entityName.toLowerCase() : "record";
    return `Performed ${String(parsed.action).toLowerCase()} on ${target}: ${parsed.name}`;
  }
  if (keys.length === 1 && parsed.status) {
    return `Changed status to ${formatScalar(parsed.status)}`;
  }

  // Case 5: Generic object key-value formatting
  const pairs = keys
    .filter((k) => !SENSITIVE_KEYS.has(k.toLowerCase()))
    .map((k) => `${toLabel(k)}: ${redactIfSensitive(k, parsed[k])}`);

  return pairs.length > 0 ? pairs.join(" · ") : "No additional details available";
}

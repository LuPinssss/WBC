import React, { useCallback, useEffect, useState } from "react";
import { Check, Lock, Minus, Shield } from "lucide-react";
import { DataTable, DetailsModal, StatusBadge } from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

const ROLE_DESCRIPTIONS = {
  "Super Admin": "Full system administration access.",
  Administrator: "Facility and operational management.",
  Personnel: "Daily prisoner, cell, separation, and visitation operations.",
  Visitor: "Personal profile and visitation services.",
};

const PERMISSION_MATRIX = [
  {
    capability: "Manage System Roles & Audit Logs",
    "Super Admin": true,
    Administrator: false,
    Personnel: false,
    Visitor: false,
  },
  {
    capability: "Manage Staff & User Accounts",
    "Super Admin": true,
    Administrator: true,
    Personnel: false,
    Visitor: false,
  },
  {
    capability: "Create / Update Prisoner Records & Sentences",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "Manage Cells & Execute Cell Assignments",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "Create / Deactivate Separation Restrictions",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "Decrypt & Verify Visitor Government ID (Logged)",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "Approve / Reject / Check-In Visit Appointments",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "AI Cell Recommendations (Gemini, rule-based fallback)",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "AI Recommendation Status & History",
    "Super Admin": true,
    Administrator: true,
    Personnel: false,
    Visitor: false,
  },
  {
    // Matches ReportsController: [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    capability: "Access Operational Reports & Analytics",
    "Super Admin": true,
    Administrator: true,
    Personnel: true,
    Visitor: false,
  },
  {
    capability: "Data Warehouse BI (db_warehouse)",
    "Super Admin": true,
    Administrator: false,
    Personnel: false,
    Visitor: false,
  },
  {
    capability: "Submit & View Own Visitation Appointments",
    "Super Admin": false,
    Administrator: false,
    Personnel: false,
    Visitor: true,
  },
];

export default function RoleManagement({ refreshSignal }) {
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRole, setSelectedRole] = useState(null);

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await wbcApi.roles.getAll();
      setRoles(unwrapList(res));
    } catch (err) {
      setError(err.message || "Failed to load roles from RolesController.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoles();
  }, [loadRoles, refreshSignal]);

  return (
    <div className="sa-stack">
      <div className="sa-banner sa-banner-info">
        <Lock size={16} />
        <span>
          Built-in system roles are read-only and enforced server-side via ASP.NET Core{" "}
          <code>[Authorize(Roles = "...")]</code> attributes.
        </span>
      </div>

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>System Roles (RolesController)</h3>
            <p className="sa-card-sub">
              Four predefined roles stored in <code>wbc_db.Roles</code>.
            </p>
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadRoles}
          rows={roles}
          keyField={(r) => r.roleID ?? r.roleId ?? r.roleName}
          columns={[
            {
              key: "roleID",
              header: "Role ID",
              render: (r) => <span className="sa-mono">#{r.roleID ?? r.roleId}</span>,
            },
            {
              key: "roleName",
              header: "Role Name",
              render: (r) => (
                <div className="sa-inline-badges">
                  <Shield size={15} className="sa-text-primary" />
                  <strong>{r.roleName}</strong>
                </div>
              ),
            },
            {
              key: "description",
              header: "Responsibility Scope",
              render: (r) => r.description || ROLE_DESCRIPTIONS[r.roleName] || "—",
            },
            {
              key: "protection",
              header: "Mutability",
              render: () => <StatusBadge status="Built-In Protected" />,
            },
            {
              key: "actions",
              header: "Action",
              render: (r) => (
                <button
                  type="button"
                  className="sa-btn sa-btn-ghost"
                  onClick={() => setSelectedRole(r)}
                >
                  View Permissions
                </button>
              ),
            },
          ]}
        />
      </div>

      {/* Permission Matrix */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Role-Based Access Control (RBAC) Permission Matrix</h3>
            <p className="sa-card-sub">
              Controller-level authorization mapping across WBC operational modules.
            </p>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>System Capability / Controller Scope</th>
                <th>Super Admin</th>
                <th>Administrator</th>
                <th>Personnel</th>
                <th>Visitor</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td>
                    <strong>{row.capability}</strong>
                  </td>
                  {["Super Admin", "Administrator", "Personnel", "Visitor"].map((roleKey) => (
                    <td key={roleKey}>
                      {row[roleKey] ? (
                        <span className="sa-perm-yes" title="Authorized">
                          <Check size={16} />
                        </span>
                      ) : (
                        <span className="sa-perm-no" title="Denied by backend">
                          <Minus size={16} />
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <DetailsModal
        open={!!selectedRole}
        title={`Role Details: ${selectedRole?.roleName || ""}`}
        subtitle={ROLE_DESCRIPTIONS[selectedRole?.roleName] || ""}
        onClose={() => setSelectedRole(null)}
        footer={
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => setSelectedRole(null)}
          >
            Close
          </button>
        }
      >
        {selectedRole && (
          <div className="sa-stack">
            <p className="sa-muted">
              Authorized capabilities enforced by the backend for{" "}
              <strong>{selectedRole.roleName}</strong>:
            </p>
            <ul className="sa-perm-list">
              {PERMISSION_MATRIX.filter((m) => m[selectedRole.roleName]).map((m) => (
                <li key={m.capability}>
                  <Check size={15} className="sa-text-success" /> {m.capability}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DetailsModal>
    </div>
  );
}
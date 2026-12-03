import React, { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Lock, Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  FilterDropdown,
  Pagination,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

const ALL_ROLE_OPTIONS = ["Super Admin", "Administrator", "Personnel", "Visitor"];
const ADMIN_ROLE_OPTIONS = ["Personnel", "Visitor"];

export default function UserManagement({
  subView = "users-list",
  currentUser,
  globalSearch = "",
  refreshSignal,
  onDataChanged,
}) {
  const callerRole = String(currentUser?.role || currentUser?.Role || "").trim().toLowerCase();
  const isAdminScoped = callerRole === "administrator";
  const assignableRoleOptions = isAdminScoped ? ADMIN_ROLE_OPTIONS : ALL_ROLE_OPTIONS;

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [regDateFilter, setRegDateFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [selectedUser, setSelectedUser] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    roleName: "Personnel",
    isActive: true,
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [usersRes, rolesRes] = await Promise.allSettled([
        wbcApi.users.getAll(),
        wbcApi.users.assignableRoles(),
      ]);
      if (usersRes.status === "rejected") {
        throw usersRes.reason;
      }
      setUsers(unwrapList(usersRes.value));
      if (rolesRes.status === "fulfilled") {
        setRoles(unwrapList(rolesRes.value));
      }
    } catch (err) {
      setError(err.message || "Failed to load user accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const normalizedUsers = useMemo(() => {
    return users.map((u) => {
      const id = u.userID ?? u.userId ?? u.id;
      const fullName =
        u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || `User #${id}`;
      const roleName = u.roleName || u.role?.roleName || roles.find((r) => (r.roleID ?? r.id) === u.roleID)?.roleName || "Unknown";
      const isActive = u.isActive !== undefined ? Boolean(u.isActive) : String(u.status || "Active").toLowerCase() === "active";
      const lockoutEnd = u.lockoutEnd ? new Date(u.lockoutEnd) : null;
      const isLocked = lockoutEnd && lockoutEnd.getTime() > Date.now();
      const failedAttempts = Number(u.failedLoginAttempts ?? u.accessFailedCount ?? 0);
      const verificationStatus = u.verificationStatus ?? u.VerificationStatus ?? null;
      // A visitor who registered but has not been approved yet.
      const isPending = !isActive && String(verificationStatus || "").toLowerCase() === "pending";

      return {
        ...u,
        _id: id,
        _isPending: isPending,
        _fullName: fullName,
        _roleName: roleName,
        _isActive: isActive,
        _isLocked: isLocked,
        _lockoutEnd: lockoutEnd,
        _failedAttempts: failedAttempts,
      };
    });
  }, [users, roles]);

  const filteredUsers = useMemo(() => {
    const list = normalizedUsers.filter((u) => {
      if (subView === "users-login-activity" && u._failedAttempts === 0 && !u._isLocked && !u.lastLoginAt) {
        // Still allow viewing all users if none have explicit login counters
      }
      if (roleFilter !== "All" && u._roleName !== roleFilter) return false;
      if (statusFilter === "Active" && !u._isActive) return false;
      if (statusFilter === "Inactive" && (u._isActive || u._isPending)) return false;
      if (statusFilter === "Pending Approval" && !u._isPending) return false;
      if (statusFilter === "Locked" && !u._isLocked) return false;
      if (regDateFilter) {
        const createdIso = u.createdAt ? String(u.createdAt).slice(0, 10) : "";
        if (createdIso !== regDateFilter) return false;
      }
      if (effectiveSearch) {
        const hay = `${u._id} ${u._fullName} ${u.email || ""} ${u._roleName}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortOrder === "oldest") {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return ta - tb || Number(a._id) - Number(b._id);
      }
      if (sortOrder === "name-asc") {
        return a._fullName.localeCompare(b._fullName);
      }
      if (sortOrder === "name-desc") {
        return b._fullName.localeCompare(a._fullName);
      }
      // newest
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || Number(b._id) - Number(a._id);
    });
    return sorted;
  }, [normalizedUsers, roleFilter, statusFilter, regDateFilter, sortOrder, effectiveSearch, subView]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredUsers, safePage, pageSize]
  );

  const isCurrentSelf = (u) => {
    if (!currentUser) return false;
    const myId = currentUser.userId ?? currentUser.userID ?? currentUser.UserID;
    if (myId && Number(u._id) === Number(myId)) return true;
    if (currentUser.email && u.email && u.email.toLowerCase() === currentUser.email.toLowerCase()) return true;
    return false;
  };

  const isProtectedAccount = (u) => {
    const targetRole = String(u?._roleName || "").toLowerCase();
    if (targetRole === "super admin") return true;
    if (isAdminScoped && (targetRole === "administrator" || isCurrentSelf(u))) return true;
    return false;
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setForm({
      fullName: "",
      email: "",
      password: "",
      roleName: "Personnel",
      isActive: true,
    });
    setFormError("");
    setEditorOpen(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setForm({
      fullName: u._fullName,
      email: u.email || "",
      password: "",
      roleName: u._roleName,
      isActive: u._isActive,
    });
    setFormError("");
    setEditorOpen(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!form.fullName.trim() || !form.email.trim()) {
      setFormError("Full name and email address are required.");
      return;
    }

    if (!editingUser) {
      // Enforce documented backend password policy (8+ chars, upper, lower, digit, special)
      const pw = form.password;
      const validPw =
        pw.length >= 8 &&
        /[A-Z]/.test(pw) &&
        /[a-z]/.test(pw) &&
        /[0-9]/.test(pw) &&
        /[^A-Za-z0-9]/.test(pw);
      if (!validPw) {
        setFormError(
          "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
        );
        return;
      }
    }

    if (editingUser && isProtectedAccount(editingUser)) {
      setFormError("This account is protected and cannot be modified through User Management.");
      return;
    }

    if (isAdminScoped && !ADMIN_ROLE_OPTIONS.includes(form.roleName)) {
      setFormError("Administrators can only assign Personnel or Visitor roles.");
      return;
    }

    if (editingUser && isCurrentSelf(editingUser) && form.roleName !== "Super Admin") {
      setFormError("Safety rule: You cannot downgrade your own Super Admin role.");
      return;
    }

    const [firstName, ...lastNameParts] = form.fullName.trim().split(/\s+/);
    const lastName = lastNameParts.join(" ");
    if (!lastName) {
      setFormError("Please enter both a first and last name.");
      return;
    }

    const matchedRole = roles.find((r) => r.roleName === form.roleName);
    const payload = {
      firstName,
      lastName,
      email: form.email.trim(),
      roleID: matchedRole ? matchedRole.roleID ?? matchedRole.id : undefined,
      roleName: form.roleName,
      isActive: form.isActive,
      ...(editingUser ? {} : { password: form.password }),
    };

    setSaving(true);
    try {
      if (editingUser) {
        await wbcApi.users.update(editingUser._id, payload);
        setNotice(`Updated account for ${form.fullName.trim()}.`);
      } else {
        await wbcApi.users.create(payload);
        setNotice(`Created new ${form.roleName} account for ${form.fullName.trim()}.`);
      }
      setEditorOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err.message || "Failed to save user account.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!confirmAction) return;
    setSaving(true);
    try {
      if (confirmAction.type === "deactivate") {
        await wbcApi.users.deactivate(confirmAction.user._id);
        setNotice(`Deactivated account: ${confirmAction.user._fullName}.`);
      } else {
        await wbcApi.users.activate(confirmAction.user._id);
        setNotice(`Activated account: ${confirmAction.user._fullName}.`);
      }
      setConfirmAction(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || "Account status update failed.");
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    const validPw =
      newPassword.length >= 8 &&
      /[A-Z]/.test(newPassword) &&
      /[a-z]/.test(newPassword) &&
      /[0-9]/.test(newPassword) &&
      /[^A-Za-z0-9]/.test(newPassword);
    if (!validPw) {
      setFormError("New password must be 8+ chars with uppercase, lowercase, number, and special character.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      await wbcApi.users.resetPassword(resetTarget._id, { newPassword });
      setNotice(`Password reset completed for ${resetTarget._fullName}.`);
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      setFormError(
        err.status === 404 || err.status === 405
          ? "Endpoint POST /api/Users/{id}/reset-password is not exposed by the current backend build."
          : err.message || "Password reset failed."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sa-stack">
      {notice && (
        <div className="sa-banner sa-banner-success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              {subView === "users-login-activity"
                ? "Login & Lockout Activity"
                : subView === "users-status"
                ? "Account Status & Lockouts"
                : "System User Accounts"}
            </h3>
            <p className="sa-card-sub">
              {isAdminScoped
                ? "Manage Personnel and Visitor accounts, account status, and approvals."
                : "Manage Super Admin (protected), Administrator, Personnel, and Visitor accounts enforced via UsersController."}
            </p>
          </div>
          <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Create User Account
          </button>
        </div>

        {/* Summary Strip */}
        <div className="sa-mini-stats">
          <div>
            <span>Total Accounts</span>
            <strong>{normalizedUsers.length}</strong>
          </div>
          <div>
            <span>Active Accounts</span>
            <strong>{normalizedUsers.filter((u) => u._isActive).length}</strong>
          </div>
          <div>
            <span>Pending Approval</span>
            <strong>{normalizedUsers.filter((u) => u._isPending).length}</strong>
          </div>
          <div>
            <span>Deactivated</span>
            <strong>{normalizedUsers.filter((u) => !u._isActive && !u._isPending).length}</strong>
          </div>
          <div>
            <span>Currently Locked Out</span>
            <strong>{normalizedUsers.filter((u) => u._isLocked).length}</strong>
          </div>
        </div>

        {/* Toolbar */}
        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search by name, email, or user ID..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Role"
              value={roleFilter}
              onChange={(val) => {
                setRoleFilter(val);
                setPage(1);
              }}
              options={["All", ...assignableRoleOptions]}
            />
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              options={["All", "Active", "Inactive", "Pending Approval", "Locked"]}
            />
            <label className="sa-filter-group">
              <span>Registered</span>
              <input
                type="date"
                value={regDateFilter}
                onChange={(e) => {
                  setRegDateFilter(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <FilterDropdown
              label="Sort"
              value={sortOrder}
              onChange={(val) => {
                setSortOrder(val);
                setPage(1);
              }}
              options={[
                { value: "newest", label: "Newest First" },
                { value: "oldest", label: "Oldest First" },
                { value: "name-asc", label: "Name A–Z" },
                { value: "name-desc", label: "Name Z–A" },
              ]}
            />
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={pagedUsers}
          keyField="_id"
          emptyTitle="No matching users found"
          emptyDescription="Adjust your search query or role/status filters."
          columns={[
            { key: "_id", header: "ID", render: (u) => <span className="sa-mono">#{u._id}</span> },
            {
              key: "_fullName",
              header: "User",
              render: (u) => (
                <div>
                  <strong>{u._fullName}</strong>
                  {isCurrentSelf(u) && <span className="sa-chip sa-chip-self">You</span>}
                  {String(u._roleName || "").toLowerCase() === "super admin" && (
                    <span className="sa-chip">Protected</span>
                  )}
                  <div className="sa-muted-xs">{u.email || "No email"}</div>
                </div>
              ),
            },
            {
              key: "_roleName",
              header: "Role",
              render: (u) => <StatusBadge status={u._roleName} />,
            },
            {
              key: "_isActive",
              header: "Account Status",
              render: (u) => (
                <div className="sa-inline-badges">
                  <StatusBadge status={u._isActive ? "Active" : u._isPending ? "Pending Approval" : "Inactive"} />
                  {u._isLocked && <StatusBadge status="Locked" />}
                </div>
              ),
            },
            {
              key: "lockout",
              header: "Security / Lockout",
              render: (u) =>
                u._isLocked ? (
                  <span className="sa-text-danger">
                    <Lock size={13} /> Locked until {u._lockoutEnd.toLocaleTimeString()}
                  </span>
                ) : (
                  <span className="sa-muted-xs">
                    Failed attempts: {u._failedAttempts} / 5
                  </span>
                ),
            },
            {
              key: "actions",
              header: "Actions",
              render: (u) => {
                const self = isCurrentSelf(u);
                const protectedAcct = isProtectedAccount(u);
                return (
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-btn sa-btn-ghost"
                      onClick={() => setSelectedUser(u)}
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      className="sa-btn sa-btn-ghost"
                      disabled={protectedAcct}
                      title={protectedAcct ? "Protected account cannot be modified" : "Edit user"}
                      onClick={() => openEditModal(u)}
                    >
                      Edit
                    </button>
                    {!isAdminScoped && (
                      <button
                        type="button"
                        className="sa-btn sa-btn-ghost"
                        disabled={protectedAcct}
                        onClick={() => {
                          setResetTarget(u);
                          setNewPassword("");
                          setFormError("");
                        }}
                        title={protectedAcct ? "Protected Super Admin account" : "Reset Password"}
                      >
                        <KeyRound size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`sa-btn ${u._isActive ? "sa-btn-danger-outline" : "sa-btn-ghost"}`}
                      disabled={self || protectedAcct}
                      title={
                        protectedAcct
                          ? "Super Admin accounts are protected"
                          : self
                          ? "Cannot deactivate your own account"
                          : u._isPending
                          ? "Approve this account"
                          : u._isActive
                          ? "Deactivate account"
                          : "Activate account"
                      }
                      onClick={() =>
                        setConfirmAction({
                          type: u._isActive ? "deactivate" : "activate",
                          user: u,
                        })
                      }
                    >
                      {u._isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                    </button>
                  </div>
                );
              },
            },
          ]}
        />

        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalRecords={filteredUsers.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz);
            setPage(1);
          }}
        />
      </div>

      {/* User Details Modal */}
      <DetailsModal
        open={!!selectedUser}
        title={selectedUser?._fullName || "User Details"}
        subtitle={`User ID #${selectedUser?._id} · ${selectedUser?._roleName}`}
        onClose={() => setSelectedUser(null)}
        footer={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedUser(null)}>
            Close
          </button>
        }
      >
        {selectedUser && (
          <div className="sa-detail-grid">
            <div>
              <span>User ID</span>
              <strong>#{selectedUser._id}</strong>
            </div>
            <div>
              <span>Full Name</span>
              <strong>{selectedUser._fullName}</strong>
            </div>
            <div>
              <span>Email Address</span>
              <strong>{selectedUser.email || "—"}</strong>
            </div>
            <div>
              <span>Assigned Role</span>
              <strong>{selectedUser._roleName}</strong>
            </div>
            <div>
              <span>Account Status</span>
              <StatusBadge status={selectedUser._isActive ? "Active" : selectedUser._isPending ? "Pending Approval" : "Inactive"} />
            </div>
            <div>
              <span>Lockout State</span>
              <strong>
                {selectedUser._isLocked
                  ? `Locked until ${selectedUser._lockoutEnd.toLocaleString()}`
                  : `Unlocked (${selectedUser._failedAttempts}/5 failed attempts)`}
              </strong>
            </div>
            <div>
              <span>Created At</span>
              <strong>
                {selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleString() : "—"}
              </strong>
            </div>
            <div>
              <span>Last Updated</span>
              <strong>
                {selectedUser.updatedAt ? new Date(selectedUser.updatedAt).toLocaleString() : "—"}
              </strong>
            </div>
          </div>
        )}
      </DetailsModal>

      {/* Create / Edit User Modal */}
      <DetailsModal
        open={editorOpen}
        title={editingUser ? `Edit User: ${editingUser._fullName}` : "Create System User"}
        subtitle="Passwords are hashed via ASP.NET Core PasswordHasher on the server."
        onClose={() => setEditorOpen(false)}
      >
        <form onSubmit={handleSaveUser} className="sa-form">
          <label className="sa-field">
            <span>Full Name *</span>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="e.g., Capt. Elena Navarro"
            />
          </label>
          <label className="sa-field">
            <span>Email Address *</span>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="user@wbc-facility.gov"
            />
          </label>
          {!editingUser && (
            <label className="sa-field">
              <span>Initial Password *</span>
              <input
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 8 chars, upper, lower, digit, symbol"
              />
            </label>
          )}
          <label className="sa-field">
            <span>Assigned Role *</span>
            <select
              value={form.roleName}
              disabled={editingUser && isCurrentSelf(editingUser)}
              onChange={(e) => setForm({ ...form, roleName: e.target.value })}
            >
              {assignableRoleOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="sa-checkbox-field">
            <input
              type="checkbox"
              checked={form.isActive}
              disabled={editingUser && isCurrentSelf(editingUser)}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            <span>Account Active</span>
          </label>

          {formError && <div className="sa-form-error">{formError}</div>}

          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingUser ? "Save Changes" : "Create Account"}
            </button>
          </div>
        </form>
      </DetailsModal>

      {/* Reset Password Modal */}
      <DetailsModal
        open={!!resetTarget}
        title={`Reset Password: ${resetTarget?._fullName || ""}`}
        subtitle="Submits a secure password reset request to the backend."
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handlePasswordReset} className="sa-form">
          <label className="sa-field">
            <span>New Strong Password *</span>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, upper, lower, number, special"
            />
          </label>
          {formError && <div className="sa-form-error">{formError}</div>}
          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setResetTarget(null)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Updating..." : "Reset Password"}
            </button>
          </div>
        </form>
      </DetailsModal>

      {/* Activation / Deactivation Confirmation */}
      <ConfirmationModal
        open={!!confirmAction}
        title={
          confirmAction?.type === "deactivate"
            ? "Deactivate User Account?"
            : confirmAction?.user?._isPending
            ? "Approve User Account?"
            : "Activate User Account?"
        }
        message={
          confirmAction?.type === "deactivate"
            ? `Deactivating "${confirmAction?.user?._fullName}" will immediately invalidate active JWT sessions on their next API request.`
            : confirmAction?.user?._isPending
            ? `Approve "${confirmAction?.user?._fullName}"? This verifies the visitor and lets them sign in.`
            : `Restore system access for "${confirmAction?.user?._fullName}"?`
        }
        confirmLabel={
          confirmAction?.type === "deactivate"
            ? "Deactivate Account"
            : confirmAction?.user?._isPending
            ? "Approve Account"
            : "Activate Account"
        }
        variant={confirmAction?.type === "deactivate" ? "danger" : "primary"}
        busy={saving}
        onConfirm={handleConfirmStatusChange}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
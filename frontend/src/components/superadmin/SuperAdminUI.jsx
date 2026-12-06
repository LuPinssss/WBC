import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  User,
  X,
} from "lucide-react";

export function LoadingSpinner({ label = "Loading..." }) {
  return (
    <div className="sa-state-box" role="status">
      <div className="sa-spinner" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({
  title = "Unable to Load Records",
  message = "An unexpected error occurred while contacting the server.",
  onRetry,
}) {
  return (
    <div className="sa-state-box" role="alert">
      <AlertTriangle size={28} className="sa-text-danger" />
      <h4>{title}</h4>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="sa-btn sa-btn-secondary" onClick={onRetry}>
          <RefreshCw size={14} /> Retry Request
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title = "No records found",
  description = "Try adjusting your search or filter criteria.",
}) {
  return (
    <div className="sa-state-box">
      <h4>{title}</h4>
      <p>{description}</p>
    </div>
  );
}

export function StatusBadge({ status }) {
  const raw = String(status || "Unknown");
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  return <span className={`sa-badge sa-badge-${slug}`}>{raw}</span>;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: IconComponent,
  accent = "primary",
  loading = false,
  onClick,
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`sa-kpi-card sa-accent-${accent} ${onClick ? "sa-clickable" : ""}`}
      onClick={onClick}
    >
      <div className="sa-kpi-top">
        <span className="sa-kpi-title">{title}</span>
        {IconComponent && (
          <span className="sa-kpi-icon">
            <IconComponent size={18} />
          </span>
        )}
      </div>
      <div className="sa-kpi-value">
        {loading ? <span className="sa-skeleton-line" /> : value}
      </div>
      {subtitle && <div className="sa-kpi-sub">{subtitle}</div>}
    </Tag>
  );
}

export function ChartCard({ title, subtitle, badge, action, children }) {
  return (
    <section className="sa-card">
      <div className="sa-card-header">
        <div>
          <div className="sa-card-title-row">
            <h3>{title}</h3>
            {badge && <span className="sa-chip">{badge}</span>}
          </div>
          {subtitle && <p className="sa-card-sub">{subtitle}</p>}
        </div>
        {action && <div>{action}</div>}
      </div>
      <div>{children}</div>
    </section>
  );
}

export function SearchBar({ value, onChange, placeholder = "Search..." }) {
  return (
    <div className="sa-search-box">
      <Search size={15} className="sa-search-icon" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {value && (
        <button
          type="button"
          className="sa-search-clear"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function FilterDropdown({ label, value, onChange, options = [] }) {
  return (
    <label className="sa-filter-group">
      <span>{label}:</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((opt) => {
          const val = typeof opt === "object" ? opt.value : opt;
          const lbl = typeof opt === "object" ? opt.label : opt;
          return (
            <option key={String(val)} value={val}>
              {lbl}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export function DataTable({
  columns = [],
  rows = [],
  keyField = "id",
  loading = false,
  error = "",
  onRetry,
  emptyTitle = "No records found",
  emptyDescription = "No entries match your current filter criteria.",
}) {
  if (loading) return <LoadingSpinner label="Loading records..." />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows || rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="sa-table-wrap">
      <table className="sa-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key}>{col.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const rowKey =
              typeof keyField === "function"
                ? keyField(row, idx)
                : row?.[keyField] ?? idx;
            return (
              <tr key={rowKey}>
                {columns.map((col) => (
                  <td key={col.key}>
                    {col.render ? col.render(row, idx) : row?.[col.key] ?? "—"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalRecords = 0,
  pageSize = 20,
  onPageChange,
  onPageSizeChange,
}) {
  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  return (
    <div className="sa-pagination">
      <span className="sa-muted-xs">
        Page <strong>{currentPage}</strong> of <strong>{safeTotalPages}</strong> (
        {Number(totalRecords || 0).toLocaleString()} total records)
      </span>

      <div className="sa-pagination-controls">
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
          >
            {[10, 20, 50, 100].map((sz) => (
              <option key={sz} value={sz}>
                {sz} / page
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="sa-btn sa-btn-ghost"
          disabled={currentPage <= 1}
          onClick={() => onPageChange && onPageChange(currentPage - 1)}
        >
          <ChevronLeft size={14} /> Prev
        </button>

        <button
          type="button"
          className="sa-btn sa-btn-ghost"
          disabled={currentPage >= safeTotalPages}
          onClick={() => onPageChange && onPageChange(currentPage + 1)}
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export function DetailsModal({
  open,
  title,
  subtitle,
  wide = false,
  onClose,
  footer,
  children,
}) {
  if (!open) return null;
  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div
        className={`sa-modal ${wide ? "sa-modal-lg" : ""}`}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sa-modal-header">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="sa-modal-sub">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="sa-icon-btn"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="sa-modal-body">{children}</div>
        {footer && <div className="sa-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmationModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  busy = false,
  onConfirm,
  onCancel,
  children = null,
}) {
  if (!open) return null;
  return (
    <div className="sa-modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div
        className="sa-modal sa-modal-sm"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sa-modal-header">
          <div className="sa-modal-title-row">
            {variant === "danger" && (
              <AlertTriangle size={18} className="sa-text-danger" />
            )}
            <h3>{title}</h3>
          </div>
          <button
            type="button"
            className="sa-icon-btn"
            disabled={busy}
            aria-label="Close confirmation"
            onClick={onCancel}
          >
            <X size={18} />
          </button>
        </div>
        <div className="sa-modal-body">
          <p className="sa-muted">{message}</p>
          {children}
        </div>
        <div className="sa-modal-footer">
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`sa-btn ${
              variant === "danger" ? "sa-btn-danger" : "sa-btn-primary"
            }`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NotificationPanel({
  notifications,
  items,
  onSelectRoute,
  onNavigate,
  user,
}) {
  const list = Array.isArray(notifications)
    ? notifications
    : Array.isArray(items)
    ? items
    : [];
  const navigateFn = onSelectRoute || onNavigate;
  const userKey = user?.userId ?? user?.userID ?? user?.email ?? "staff";
  const storageKey = `wbc_read_notifs_${userKey}`;

  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const readSet = new Set(readIds);
  const unreadCount = list.filter((n, idx) => !readSet.has(n.id || `${n.route}-${idx}`)).length;

  const markRead = (notifId) => {
    if (!notifId) return;
    setReadIds((prev) => {
      if (prev.includes(notifId)) return prev;
      const next = [...prev.slice(-80), notifId];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const markAllRead = () => {
    const allIds = list.map((n, idx) => n.id || `${n.route}-${idx}`);
    setReadIds(allIds);
    try {
      localStorage.setItem(storageKey, JSON.stringify(allIds));
    } catch {
      // ignore
    }
  };

  return (
    <div className="sa-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className="sa-topbar-icon-btn"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="sa-dot-badge">{unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="sa-popover">
          <div className="sa-popover-head">
            <strong>Operational Alerts</strong>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="sa-muted-xs">{unreadCount} unread</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="sa-btn sa-btn-ghost"
                  style={{ padding: "2px 6px", fontSize: "0.72rem" }}
                  onClick={markAllRead}
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>
          {list.length === 0 ? (
            <div style={{ padding: "14px", fontSize: "0.78rem" }} className="sa-muted">
              No pending administrative alerts.
            </div>
          ) : (
            <div className="sa-notif-list">
              {list.map((n, idx) => {
                const nid = n.id || `${n.route}-${idx}`;
                const isUnread = !readSet.has(nid);
                return (
                  <button
                    key={nid}
                    type="button"
                    className="sa-notif-item"
                    style={{
                      opacity: isUnread ? 1 : 0.72,
                      borderLeft: isUnread ? "3px solid #1a237e" : "3px solid transparent",
                    }}
                    onClick={() => {
                      markRead(nid);
                      setOpen(false);
                      if (n.route && navigateFn) navigateFn(n.route);
                    }}
                  >
                    <strong>
                      {isUnread ? "• " : ""}
                      {n.title}
                    </strong>
                    <span>{n.description}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ProfileMenu({ user, onNavigate, onLogout }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const displayName = user?.fullName || user?.name || user?.email || "Super Admin";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "SA";

  return (
    <div className="sa-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className="sa-profile-trigger"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sa-avatar">{initials}</span>
        <span className="sa-profile-meta">
          <strong>{displayName}</strong>
          <small>{user?.role || "Super Admin"}</small>
        </span>
        <ChevronDown size={15} />
      </button>

      {open && (
        <div className="sa-popover">
          <div className="sa-popover-head">
            <strong>{displayName}</strong>
            <span className="sa-chip">{user?.role || "Super Admin"}</span>
          </div>
          <button
            type="button"
            className="sa-menu-item"
            onClick={() => {
              setOpen(false);
              if (onNavigate) onNavigate("account-profile");
            }}
          >
            <User size={15} /> My Profile
          </button>
          <button
            type="button"
            className="sa-menu-item"
            onClick={() => {
              setOpen(false);
              if (onNavigate) onNavigate("account-password");
            }}
          >
            <KeyRound size={15} /> Change Password
          </button>
          <div className="sa-menu-divider" />
          <button
            type="button"
            className="sa-menu-item sa-text-danger"
            onClick={() => {
              setOpen(false);
              if (onLogout) onLogout();
            }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

export const ProfileDropdown = ProfileMenu;
export const DashboardCard = StatCard;
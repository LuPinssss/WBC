import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Database,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Scale,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";

export const SUPERADMIN_NAV_SECTIONS = [
  {
    id: "sec-dashboard",
    title: "A. Dashboard",
    icon: LayoutDashboard,
    items: [
      { key: "dashboard-overview", label: "Overview" },
      { key: "dashboard-stats", label: "Operational Statistics" },
      { key: "dashboard-activity", label: "System Activity" },
    ],
  },
  {
    id: "sec-users",
    title: "B. User & Access Management",
    icon: Users,
    items: [
      { key: "users-list", label: "User Management" },
      { key: "roles-list", label: "Role Management" },
      { key: "roles-permissions", label: "Permission Management" },
      { key: "users-status", label: "Account Status" },
      { key: "users-login-activity", label: "Login Activity" },
    ],
  },
  {
    id: "sec-prisoners",
    title: "C. Prisoner Management",
    icon: Scale,
    items: [
      { key: "prisoners-records", label: "Prisoner Records" },
      { key: "prisoners-classifications", label: "Prisoner Classifications" },
      { key: "prisoners-sentences", label: "Prisoner Sentences" },
      { key: "prisoners-status", label: "Prisoner Status" },
    ],
  },
  {
    id: "sec-cells",
    title: "D. Cell Management",
    icon: Building2,
    items: [
      { key: "cells-records", label: "Cell Records" },
      { key: "cells-assignments", label: "Cell Assignments" },
      { key: "cells-occupancy", label: "Cell Occupancy" },
      { key: "cells-availability", label: "Cell Availability" },
    ],
  },
  {
    id: "sec-separation",
    title: "E. Separation Management",
    icon: ShieldAlert,
    items: [
      { key: "separation-restrictions", label: "Separation Restrictions" },
      { key: "separation-conflicts", label: "Conflict Records" },
      { key: "separation-history", label: "Restriction History" },
    ],
  },
  {
    id: "sec-visitors",
    title: "F. Visitor Management",
    icon: UserCheck,
    items: [
      { key: "visitors-records", label: "Visitor Records" },
      { key: "visitors-verification", label: "Visitor Verification" },
      { key: "visitors-id", label: "Visitor ID Management" },
    ],
  },
  {
    id: "sec-visitation",
    title: "G. Visitation Management",
    icon: CalendarCheck,
    items: [
      { key: "visitation-all", label: "Visit Appointments" },
      { key: "visitation-pending", label: "Pending Approvals" },
      { key: "visitation-approved", label: "Approved Appointments" },
      { key: "visitation-rejected", label: "Rejected Appointments" },
      { key: "visitation-history", label: "Visitation History" },
    ],
  },
  {
    id: "sec-analytics",
    title: "H. Analytics & Reports",
    icon: BarChart3,
    items: [
      { key: "analytics-warehouse", label: "Warehouse BI" },
      { key: "analytics-overview", label: "Operational Overview" },
      { key: "analytics-monthly", label: "Monthly Assignment Trends" },
      { key: "analytics-classification", label: "Assignment by Classification" },
      { key: "analytics-cell-activity", label: "Cell Assignment Activity" },
      { key: "analytics-export", label: "Reports and Export" },
    ],
  },
  {
    id: "sec-system",
    title: "I. System Administration",
    icon: ServerCog,
    items: [
      { key: "system-audit", label: "Audit Logs" },
      { key: "system-security", label: "Security Monitoring" },
      { key: "system-config", label: "System Configuration" },
      { key: "system-etl", label: "Database and ETL Monitoring" },
    ],
  },
  {
    id: "sec-account",
    title: "J. Account",
    icon: UserCircle,
    items: [
      { key: "account-profile", label: "My Profile" },
      { key: "account-password", label: "Change Password" },
      { key: "account-logout", label: "Logout", danger: true },
    ],
  },
];

export default function AdminSidebar({
  activeRoute,
  onSelectRoute,
  onLogout,
  badges = {},
  mobileOpen = false,
  onCloseMobile,
}) {
  const [expanded, setExpanded] = useState(() => {
    const initial = {};
    SUPERADMIN_NAV_SECTIONS.forEach((s) => {
      initial[s.id] = true;
    });
    return initial;
  });

  const toggleSection = (id) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleItemClick = (item) => {
    if (item.key === "account-logout") {
      onLogout();
      return;
    }
    onSelectRoute(item.key);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {mobileOpen && <div className="sa-sidebar-backdrop" onClick={onCloseMobile} />}
      <aside
        className={`sa-sidebar ${mobileOpen ? "sa-sidebar-open" : ""}`}
        aria-label="Super Admin Navigation"
      >
        <div className="sa-brand">
          <div className="sa-brand-logo">
            <Landmark size={24} />
          </div>
          <div className="sa-brand-copy">
            <strong>W.B.C SYSTEM</strong>
            <span>Super Admin Console</span>
          </div>
          <button
            type="button"
            className="sa-mobile-close"
            onClick={onCloseMobile}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sa-sidebar-scroll">
          {SUPERADMIN_NAV_SECTIONS.map((section) => {
            const SectionIcon = section.icon;
            const isOpen = !!expanded[section.id];
            const sectionHasActive = section.items.some((i) => i.key === activeRoute);

            return (
              <div key={section.id} className="sa-nav-group">
                <button
                  type="button"
                  className={`sa-nav-group-btn ${sectionHasActive ? "sa-group-active" : ""}`}
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isOpen}
                >
                  <span className="sa-nav-group-left">
                    <SectionIcon size={16} />
                    <span>{section.title}</span>
                  </span>
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>

                {isOpen && (
                  <div className="sa-nav-sublist">
                    {section.items.map((item) => {
                      const badgeCount = badges[item.key];
                      const active = activeRoute === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          className={`sa-nav-link ${active ? "sa-active" : ""} ${
                            item.danger ? "sa-nav-danger" : ""
                          }`}
                          aria-current={active ? "page" : undefined}
                          onClick={() => handleItemClick(item)}
                        >
                          <span>{item.label}</span>
                          {badgeCount > 0 && (
                            <span
                              className={`sa-nav-badge ${
                                item.key === "separation-conflicts" ? "sa-badge-alert" : ""
                              }`}
                            >
                              {badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sa-sidebar-foot">
          <div className="sa-security-pill">
            <ShieldCheck size={14} />
            <span>RBAC & JWT Enforced</span>
          </div>
        </div>
      </aside>
    </>
  );
}
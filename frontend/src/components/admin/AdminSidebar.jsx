
import {
  LayoutDashboard,
  Users,
  UserCog,
  FileText,
  Building2,
  BedDouble,
  ShieldAlert,
  UserRound,
  CalendarDays,
  BarChart3,
  UserCircle,
  LogOut,
} from "lucide-react";

export const ADMIN_NAV_SECTIONS = [
  {
    title: "A. Dashboard",
    items: [
      {
        key: "admin-dashboard-overview",
        label: "Dashboard Overview",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: "B. User Management",
    items: [
      {
        key: "admin-users-list",
        label: "User Management",
        icon: UserCog,
      },
    ],
  },
  {
    title: "C. Prisoner Management",
    items: [
      {
        key: "admin-prisoners-records",
        label: "Prisoner Records",
        icon: Users,
      },
      {
        key: "admin-prisoners-sentences",
        label: "Prisoner Sentences",
        icon: FileText,
      },
    ],
  },
  {
    title: "D. Cell Management",
    items: [
      {
        key: "admin-cells-records",
        label: "Cell Records",
        icon: Building2,
      },
      {
        key: "admin-cells-assignments",
        label: "Cell Assignments",
        icon: BedDouble,
      },
    ],
  },
  {
    title: "E. Separation Management",
    items: [
      {
        key: "admin-separation-restrictions",
        label: "Separation Restrictions",
        icon: ShieldAlert,
      },
    ],
  },
  {
    title: "F. Visitor Management",
    items: [
      {
        key: "admin-visitors-records",
        label: "Visitor Records",
        icon: UserRound,
      },
    ],
  },
  {
    title: "G. Visitation Management",
    items: [
      {
        key: "admin-visitation-appointments",
        label: "Visit Appointments",
        icon: CalendarDays,
      },
    ],
  },
  {
    title: "H. Reports & Analytics",
    items: [
      {
        key: "admin-reports-analytics",
        label: "Reports and Analytics",
        icon: BarChart3,
      },
    ],
  },
  {
    title: "I. Account",
    items: [
      {
        key: "admin-account-profile",
        label: "My Profile",
        icon: UserCircle,
      },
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
  const handleNavigation = (routeKey) => {
    onSelectRoute?.(routeKey);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          className="adm-sidebar-backdrop"
          aria-label="Close navigation"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`adm-sidebar ${mobileOpen ? "is-open" : ""}`}
        aria-label="Administrator Navigation"
      >
        <div className="adm-sidebar-brand">
          <div className="adm-sidebar-brand-mark">W</div>
          <div>
            <strong>WBC SYSTEM</strong>
            <span>Administrator Console</span>
          </div>
        </div>

        <nav className="adm-sidebar-nav">
          {ADMIN_NAV_SECTIONS.map((section) => (
            <div className="adm-sidebar-section" key={section.title}>
              <div className="adm-sidebar-section-title">
                {section.title}
              </div>

              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.key;
                const badge = badges[item.key];

                return (
                  <button
                    type="button"
                    key={item.key}
                    className={`adm-sidebar-link ${active ? "active" : ""}`}
                    onClick={() => handleNavigation(item.key)}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={17} strokeWidth={1.8} />

                    <span>{item.label}</span>

                    {Number(badge) > 0 && (
                      <span className="adm-sidebar-badge">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="adm-sidebar-footer">
          <button
            type="button"
            className="adm-sidebar-link adm-sidebar-logout"
            onClick={() => {
              onCloseMobile?.();
              onLogout?.();
            }}
          >
            <LogOut size={17} strokeWidth={1.8} />
            <span>Logout</span>
          </button>

          <div className="adm-sidebar-footer-note">
            WBC Prison Management System
          </div>
        </div>
      </aside>
    </>
  );
}

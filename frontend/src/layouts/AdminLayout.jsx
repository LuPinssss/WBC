
import { useState } from "react";
import AdminHeader from "../components/superadmin/AdminHeader";
import AdminSidebar from "../components/admin/AdminSidebar";
import "../styles/superadmin.css";

export default function AdminLayout({
  activeRoute,
  onSelectRoute,
  pageTitle,
  breadcrumb,
  globalSearch,
  onGlobalSearchChange,
  notifications = [],
  badges = {},
  user,
  onLogout,
  onRefresh,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="sa-shell adm-shell">
      <style>{`
        .adm-shell {
          min-height: 100vh;
        }

        .adm-sidebar {
          width: 260px;
          min-width: 260px;
          height: 100vh;
          position: sticky;
          top: 0;
          display: flex;
          flex-direction: column;
          background: #101a3a;
          color: #fff;
          z-index: 40;
          overflow: hidden;
        }

        .adm-sidebar-brand {
          min-height: 82px;
          padding: 18px 20px;
          display: flex;
          align-items: center;
          gap: 12px;
          border-bottom: 1px solid rgba(255,255,255,.1);
        }

        .adm-sidebar-brand-mark {
          width: 40px;
          height: 40px;
          flex: 0 0 40px;
          display: grid;
          place-items: center;
          border-radius: 11px;
          background: #3156c8;
          color: #fff;
          font-size: 20px;
          font-weight: 800;
        }

        .adm-sidebar-brand strong,
        .adm-sidebar-brand span {
          display: block;
        }

        .adm-sidebar-brand strong {
          font-size: 13px;
          letter-spacing: .7px;
        }

        .adm-sidebar-brand span {
          margin-top: 4px;
          color: #aebbdc;
          font-size: 11px;
        }

        .adm-sidebar-nav {
          flex: 1;
          overflow-y: auto;
          padding: 16px 12px;
        }

        .adm-sidebar-section {
          margin-bottom: 18px;
        }

        .adm-sidebar-section-title {
          padding: 0 10px;
          margin-bottom: 7px;
          color: #8798c0;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: .8px;
          text-transform: uppercase;
        }

        .adm-sidebar-link {
          width: 100%;
          min-height: 40px;
          padding: 9px 11px;
          display: flex;
          align-items: center;
          gap: 11px;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: #c8d2e8;
          font: inherit;
          font-size: 12px;
          text-align: left;
          cursor: pointer;
          transition: background .15s ease, color .15s ease;
        }

        .adm-sidebar-link:hover {
          background: rgba(255,255,255,.08);
          color: #fff;
        }

        .adm-sidebar-link.active {
          background: #2949a5;
          color: #fff;
          font-weight: 600;
        }

        .adm-sidebar-link > span:nth-child(2) {
          flex: 1;
        }

        .adm-sidebar-badge {
          min-width: 21px;
          height: 21px;
          padding: 0 6px;
          display: grid;
          place-items: center;
          border-radius: 20px;
          background: #e05252;
          color: #fff;
          font-size: 10px;
          font-weight: 700;
        }

        .adm-sidebar-footer {
          padding: 12px;
          border-top: 1px solid rgba(255,255,255,.1);
        }

        .adm-sidebar-logout {
          color: #ffc4c4;
        }

        .adm-sidebar-logout:hover {
          background: rgba(220,60,60,.15);
          color: #fff;
        }

        .adm-sidebar-footer-note {
          padding: 12px 10px 2px;
          color: #8191b5;
          font-size: 10px;
        }

        .adm-layout-content {
          min-width: 0;
          width: 100%;
        }

        .adm-sidebar-backdrop {
          display: none;
        }

        @media (max-width: 900px) {
          .adm-sidebar {
            position: fixed;
            top: 0;
            bottom: 0;
            left: 0;
            height: 100dvh;
            transform: translateX(-100%);
            transition: transform .2s ease;
          }

          .adm-sidebar.is-open {
            transform: translateX(0);
          }

          .adm-sidebar-backdrop {
            display: block;
            position: fixed;
            inset: 0;
            z-index: 39;
            border: 0;
            background: rgba(8,15,35,.55);
          }
        }
      `}</style>

      <AdminSidebar
        activeRoute={activeRoute}
        onSelectRoute={onSelectRoute}
        onLogout={onLogout}
        badges={badges}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="sa-main-column adm-layout-content">
        <AdminHeader
          title={pageTitle}
          breadcrumb={breadcrumb}
          globalSearch={globalSearch}
          onGlobalSearchChange={onGlobalSearchChange}
          notifications={notifications}
          user={user}
          onNavigate={onSelectRoute}
          onLogout={onLogout}
          onOpenMobileNav={() => setMobileOpen(true)}
          onRefresh={onRefresh}
        />

        <main className="sa-content">
          {children}
        </main>
      </div>
    </div>
  );
}

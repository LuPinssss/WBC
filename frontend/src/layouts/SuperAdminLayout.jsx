import React, { useEffect, useState } from "react";
import AdminSidebar from "../components/superadmin/AdminSidebar";
import AdminHeader from "../components/superadmin/AdminHeader";

export default function SuperAdminLayout({
  activeRoute,
  onSelectRoute,
  pageTitle,
  breadcrumb,
  globalSearch,
  onGlobalSearchChange,
  notifications,
  badges,
  user,
  onLogout,
  onRefresh,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!mobileNavOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileNavOpen]);

  return (
    <div className={`sa-shell ${mobileNavOpen ? "is-mobile-nav-open" : ""}`}>
      <AdminSidebar
        activeRoute={activeRoute}
        onSelectRoute={onSelectRoute}
        onLogout={onLogout}
        badges={badges}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="sa-main-column">
        <AdminHeader
          title={pageTitle}
          breadcrumb={breadcrumb}
          globalSearch={globalSearch}
          onGlobalSearchChange={onGlobalSearchChange}
          notifications={notifications}
          user={user}
          onNavigate={onSelectRoute}
          onLogout={onLogout}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onRefresh={onRefresh}
        />

        <main className="sa-content">{children}</main>
      </div>
    </div>
  );
}
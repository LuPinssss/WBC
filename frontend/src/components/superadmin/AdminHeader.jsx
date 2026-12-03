import React from "react";
import { Menu, RefreshCw } from "lucide-react";
import { NotificationPanel, ProfileDropdown, SearchBar } from "./SuperAdminUI";

export default function AdminHeader({
  title,
  breadcrumb,
  globalSearch,
  onGlobalSearchChange,
  notifications,
  user,
  onNavigate,
  onLogout,
  onOpenMobileNav,
  onRefresh,
}) {
  return (
    <header className="sa-topbar">
      <div className="sa-topbar-left">
        <button
          type="button"
          className="sa-hamburger"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>
        <div>
          <div className="sa-breadcrumb">{breadcrumb}</div>
          <h1 className="sa-page-title">{title}</h1>
        </div>
      </div>

      <div className="sa-topbar-right">
        <SearchBar
          value={globalSearch}
          onChange={onGlobalSearchChange}
          placeholder="Quick filter current view..."
          ariaLabel="Quick filter current view"
        />

        {onRefresh && (
          <button
            type="button"
            className="sa-topbar-icon-btn"
            onClick={onRefresh}
            title="Refresh data from API"
            aria-label="Refresh data"
          >
            <RefreshCw size={17} />
          </button>
        )}

        <NotificationPanel
          notifications={notifications}
          onSelectRoute={onNavigate}
          user={user}
        />

        <ProfileDropdown user={user} onNavigate={onNavigate} onLogout={onLogout} />
      </div>
    </header>
  );
}
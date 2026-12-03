import {
  Home, Users, Building2, ShieldAlert, ClipboardCheck,
  UserCheck, CalendarDays, BarChart3, UserCircle,
} from "lucide-react";

// group  = sidebar section heading (null = no heading)
// badgeKey = name of a count in usePrisoners() shown as a badge on the link
export const EMPLOYEE_NAV_ITEMS = [
  { id: "home",         label: "Home",                    to: "/employee/home",         icon: Home,           group: null },
  { id: "prisoners",    label: "Prisoner Management",     to: "/employee/prisoners",    icon: Users,          group: "Inmates" },
  { id: "cells",        label: "Cell Management",         to: "/employee/cells",        icon: Building2,      group: "Inmates" },
  { id: "restrictions", label: "Separation Restrictions", to: "/employee/restrictions", icon: ShieldAlert,    group: "Inmates" },
  { id: "assignments",  label: "Cell Assignments",        to: "/employee/assignments",  icon: ClipboardCheck, group: "Inmates", badgeKey: "pendingApprovals" },
  { id: "visitors",     label: "Visitor Management",      to: "/employee/visitors",     icon: UserCheck,      group: "Visits", badgeKey: "pendingProfileUpdates" },
  { id: "visitation",   label: "Visitation Management",   to: "/employee/visitation",   icon: CalendarDays,   group: "Visits" },
  { id: "reports",      label: "Reports and Analytics",   to: "/employee/reports",      icon: BarChart3,      group: "System" },
  { id: "profile",      label: "My Profile",              to: "/employee/profile",      icon: UserCircle,     group: "System" },
];
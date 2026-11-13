import {
  Home, Users, Building2, ShieldAlert, ClipboardCheck,
  UserCheck, CalendarDays, BarChart3, UserCircle,
} from "lucide-react";

export const EMPLOYEE_NAV_ITEMS = [
  { id: "home",        label: "Home",                 to: "/employee/home",         icon: Home },
  { id: "prisoners",   label: "Prisoner Management",  to: "/employee/prisoners",    icon: Users },
  { id: "cells",       label: "Cell Management",      to: "/employee/cells",        icon: Building2 },
  { id: "restrictions",label: "Separation Restrictions", to: "/employee/restrictions", icon: ShieldAlert },
  { id: "assignments", label: "Cell Assignments",     to: "/employee/assignments",  icon: ClipboardCheck },
  { id: "visitors",    label: "Visitor Management",   to: "/employee/visitors",     icon: UserCheck },
  { id: "visitation",  label: "Visitation Management",to: "/employee/visitation",   icon: CalendarDays },
  { id: "reports",     label: "Reports and Analytics",to: "/employee/reports",      icon: BarChart3 },
  { id: "profile",     label: "My Profile",           to: "/employee/profile",      icon: UserCircle },
];
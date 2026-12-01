import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "./styles/employee.css";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useInRouterContext,
} from "react-router-dom";
import { PrisonerProvider } from "./data/PrisonerContext";
import { VisitorProvider } from "./data/VisitorContext";
import { VisitationProvider } from "./data/VisitationContext";
import EmployeeLayout from "./layouts/EmployeeLayout";
import Home from "./pages/home";
import PrisonerList from "./pages/prisoners/PrisonerList";
import PrisonerForm from "./pages/prisoners/PrisonerForm";
import PrisonerDetails from "./pages/prisoners/PrisonerDetails";
import CellList from "./pages/cells/CellList";
import CellForm from "./pages/cells/CellForm";
import CellDetails from "./pages/cells/CellDetails";
import CellOccupancy from "./pages/cells/CellOccupancy";
import RestrictionList from "./pages/restrictions/RestrictionList";
import RestrictionForm from "./pages/restrictions/RestrictionForm";
import AssignmentList from "./pages/assignments/AssignmentList";
import NewAssignment from "./pages/assignments/NewAssignment";
import AssignmentHistory from "./pages/assignments/AssignmentHistory";
import VisitorList from "./pages/visitors/VisitorList";
import VisitorDetails from "./pages/visitors/VisitorDetails";
import VisitorForm from "./pages/visitors/VisitorForm";
import VisitationManagement from "./pages/visitations/VisitationManagement";
import EmployeeProfile from "./pages/profile/EmployeeProfile";
import { EMPLOYEE_NAV_ITEMS } from "./constants/navigation";
import ReportsAnalyticsDashboard from "../components/reports/ReportsAnalyticsDashboard";
import { getAuthSession } from "./data/apiClient";
import { clearStoredSession, isTokenExpired } from "../services/wbcApi";

function EmployeeRoutes({ theme, onToggleTheme }) {
  return (
    <PrisonerProvider>
      <VisitorProvider>
        <VisitationProvider>
          <Routes>
            <Route
              path="/employee"
              element={
                <EmployeeLayout theme={theme} onToggleTheme={onToggleTheme} />
              }
            >
              <Route index element={<Navigate to="home" replace />} />
              <Route path="home" element={<Home />} />

              {/* Prisoner Management Routes */}
              <Route path="prisoners" element={<PrisonerList />} />
              <Route path="prisoners/new" element={<PrisonerForm />} />
              <Route path="prisoners/:id" element={<PrisonerDetails />} />
              <Route path="prisoners/:id/edit" element={<PrisonerForm />} />

              {/* Cell Management Routes */}
              <Route path="cells" element={<CellList />} />
              <Route path="cells/new" element={<CellForm />} />
              <Route path="cells/occupancy" element={<CellOccupancy />} />
              <Route path="cells/:id" element={<CellDetails />} />
              <Route path="cells/:id/edit" element={<CellForm />} />

              {/* Separation Restrictions Routes */}
              <Route path="restrictions" element={<RestrictionList />} />
              <Route path="restrictions/new" element={<RestrictionForm />} />
              <Route path="restrictions/:id/edit" element={<RestrictionForm />} />

              {/* Cell Assignments Routes */}
              <Route path="assignments" element={<AssignmentList />} />
              <Route path="assignments/new" element={<NewAssignment />} />
              <Route path="assignments/history" element={<AssignmentHistory />} />

              {/* Visitor Management Routes */}
              <Route path="visitors" element={<VisitorList />} />
              <Route path="visitors/:id" element={<VisitorDetails />} />
              <Route path="visitors/:id/edit" element={<VisitorForm />} />

              {/* Visitation Management Route */}
              <Route path="visitation" element={<VisitationManagement />} />

              {/* Employee Profile Route */}
              <Route path="profile" element={<EmployeeProfile />} />

              <Route
                path="reports/*"
                element={<ReportsAnalyticsDashboard roleTitle="Employee" />}
              />
              
              {EMPLOYEE_NAV_ITEMS.filter(
                (i) =>
                  i.id !== "home" &&
                  i.id !== "prisoners" &&
                  i.id !== "cells" &&
                  i.id !== "restrictions" &&
                  i.id !== "assignments" &&
                  i.id !== "visitors" &&
                  i.id !== "visitation" &&
                  i.id !== "reports" &&
                  i.id !== "profile"
              ).map((item) => (
                <Route
                  key={item.id}
                  path={`${item.id}/*`}
                  element={
                    <div className="e-page">
                      <header className="e-page-head">
                        <h1>{item.label}</h1>
                      </header>
                    </div>
                  }
                />
              ))}
            </Route>
            <Route path="*" element={<Navigate to="/employee/home" replace />} />
          </Routes>
        </VisitationProvider>
      </VisitorProvider>
    </PrisonerProvider>
  );
}

export default function EmployeeApp({ theme, onToggleTheme }) {
  const hasRouter = useInRouterContext();
  const session = getAuthSession();
  const role = String(session?.role || "").trim().toLowerCase();
  if (!session?.token || isTokenExpired(session.token) || role === "visitor") {
    clearStoredSession();
    window.location.replace("/");
    return null;
  }

  const content = (
    <EmployeeRoutes theme={theme} onToggleTheme={onToggleTheme} />
  );

  return hasRouter ? content : <BrowserRouter>{content}</BrowserRouter>;
}


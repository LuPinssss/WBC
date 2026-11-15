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
import { EMPLOYEE_NAV_ITEMS } from "./constants/navigation";

function EmployeeRoutes({ theme, onToggleTheme }) {
  return (
    <PrisonerProvider>
      <Routes>
        <Route
          path="/employee"
          element={<EmployeeLayout theme={theme} onToggleTheme={onToggleTheme} />}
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

          {EMPLOYEE_NAV_ITEMS.filter(
            (i) =>
              i.id !== "home" &&
              i.id !== "prisoners" &&
              i.id !== "cells" &&
              i.id !== "restrictions" &&
              i.id !== "assignments"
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
    </PrisonerProvider>
  );
}

export default function EmployeeApp({ theme, onToggleTheme }) {
  const hasRouter = useInRouterContext();
  const content = (
    <EmployeeRoutes theme={theme} onToggleTheme={onToggleTheme} />
  );

  return hasRouter ? content : <BrowserRouter>{content}</BrowserRouter>;
}
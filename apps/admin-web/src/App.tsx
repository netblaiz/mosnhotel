import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReservationsListPage } from './pages/ReservationsListPage';
import { ReservationCreatePage } from './pages/ReservationCreatePage';
import { ReservationDetailPage } from './pages/ReservationDetailPage';
import { GuestsPage } from './pages/GuestsPage';
import { GuestProfilePage } from './pages/GuestProfilePage';
import { AccessLogsPage } from './pages/AccessLogsPage';
import { ModulesPage } from './pages/ModulesPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { RoomsPage } from './pages/RoomsPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { PaymentsPage } from './pages/PaymentsPage';
import { ExpensesPage } from './pages/ExpensesPage';

// The QR-scanning library is by far the heaviest dependency, so it is only
// downloaded when someone actually opens the check-in screen.
const CheckInOutPage = lazy(() => import('./pages/CheckInOutPage').then((m) => ({ default: m.CheckInOutPage })));

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="reservations" element={<ReservationsListPage />} />
          <Route path="reservations/new" element={<ReservationCreatePage />} />
          <Route path="reservations/:reservationId" element={<ReservationDetailPage />} />
          <Route path="guests" element={<GuestsPage />} />
          <Route path="guests/:guestId" element={<GuestProfilePage />} />
          <Route
            path="check-in-out"
            element={
              <Suspense fallback={<p className="font-mono text-sm text-parchment/50">Loading scanner…</p>}>
                <CheckInOutPage />
              </Suspense>
            }
          />
          <Route path="access-logs" element={<AccessLogsPage />} />
          <Route path="properties" element={<PropertiesPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="maintenance" element={<MaintenancePage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="expenses" element={<ExpensesPage />} />
          <Route path="modules" element={<ModulesPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
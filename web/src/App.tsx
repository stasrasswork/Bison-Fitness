import { Navigate, Route, Routes } from 'react-router-dom';
import {
  AdminSettingsLayout,
  AnalyticsLayout,
  CabinetLayout,
  DictLayout,
  Layout,
  SalesLayout,
} from './components/Layout';
import { RequireRole } from './auth/RequireRole';
import HomePage from './pages/HomePage';
import WorkoutsPage from './pages/WorkoutsPage';
import WorkoutDetailPage from './pages/WorkoutDetailPage';
import MembershipsCatalogPage from './pages/MembershipsCatalogPage';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  StaffLoginPage,
} from './pages/AuthPages';
import {
  AdminOrdersPage,
  CartPage,
  DiscountsPage,
  MyOrdersPage,
  OrderDetailPage,
} from './pages/ShopPages';
import SecurityPage from './pages/SecurityPage';
import { ForbiddenPage, NotFoundPage } from './pages/ErrorPages';
import ProfilePage from './pages/ProfilePage';
import {
  MyMembershipsPage,
  MyBookingsPage,
  MyVisitsPage,
  MyPaymentsPage,
} from './pages/CabinetPages';
import { TrainerSchedulePage, RosterPage } from './pages/TrainerPages';
import { ClientsPage, ClientDetailPage } from './pages/AdminClients';
import { AdminSchedulePage } from './pages/AdminSchedule';
import { AdminBookingsPage, AdminPaymentsPage } from './pages/AdminOps';
import {
  RoomsPage,
  ServicesPage,
  WorkoutTypesPage,
  TrainersPage,
  MembershipsAdminPage,
  UsersPage,
} from './pages/AdminDictionaries';
import SettingsPage from './pages/SettingsPage';
import ReportsPage from './pages/ReportsPage';
import {
  SummaryPage,
  HallLoadPage,
  TrainerLoadPage,
  ChurnPage,
  SalesPage,
  AttendancePage,
  OrdersAnalyticsPage,
} from './pages/AnalyticsPages';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="workouts" element={<WorkoutsPage />} />
        <Route path="workouts/:id" element={<WorkoutDetailPage />} />
        <Route path="memberships" element={<MembershipsCatalogPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="admin/login" element={<StaffLoginPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="403" element={<ForbiddenPage />} />

        <Route element={<RequireRole roles={['TRAINER', 'ADMIN', 'MANAGER']} />}>
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        <Route element={<RequireRole roles={['CLIENT']} />}>
          <Route path="cabinet" element={<CabinetLayout />}>
            <Route index element={<Navigate to="memberships" replace />} />
            <Route path="memberships" element={<MyMembershipsPage />} />
            <Route path="bookings" element={<MyBookingsPage />} />
            <Route path="visits" element={<MyVisitsPage />} />
            <Route path="payments" element={<MyPaymentsPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="orders" element={<MyOrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>

        <Route element={<RequireRole roles={['TRAINER']} />}>
          <Route path="trainer" element={<TrainerSchedulePage />} />
          <Route path="trainer/workouts/:id" element={<RosterPage />} />
        </Route>

        <Route element={<RequireRole roles={['ADMIN']} />}>
          <Route path="admin/clients" element={<ClientsPage />} />
          <Route path="admin/clients/:id" element={<ClientDetailPage />} />
          <Route path="admin/schedule" element={<AdminSchedulePage />} />
          <Route path="admin/workouts/:id" element={<RosterPage />} />
          <Route path="admin/bookings" element={<AdminBookingsPage />} />
          <Route element={<SalesLayout />}>
            <Route path="admin/orders" element={<AdminOrdersPage />} />
            <Route path="admin/orders/:id" element={<OrderDetailPage admin />} />
            <Route path="admin/payments" element={<AdminPaymentsPage />} />
            <Route path="admin/discounts" element={<DiscountsPage />} />
          </Route>
          <Route path="admin/dictionaries" element={<DictLayout />}>
            <Route index element={<Navigate to="rooms" replace />} />
            <Route path="rooms" element={<RoomsPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="workout-types" element={<WorkoutTypesPage />} />
            <Route path="trainers" element={<TrainersPage />} />
            <Route path="memberships" element={<MembershipsAdminPage />} />
            <Route path="users" element={<UsersPage />} />
          </Route>
          <Route element={<AdminSettingsLayout />}>
            <Route path="admin/settings" element={<SettingsPage />} />
            <Route path="admin/security" element={<SecurityPage />} />
          </Route>
        </Route>

        <Route element={<RequireRole roles={['MANAGER']} />}>
          <Route path="settings" element={<SettingsPage />} />
          <Route path="manager/orders" element={<AdminOrdersPage />} />
          <Route path="manager/orders/:id" element={<OrderDetailPage admin />} />
        </Route>

        <Route element={<RequireRole roles={['ADMIN', 'MANAGER']} />}>
          <Route path="analytics" element={<AnalyticsLayout />}>
            <Route index element={<Navigate to="summary" replace />} />
            <Route path="summary" element={<SummaryPage />} />
            <Route path="hall-load" element={<HallLoadPage />} />
            <Route path="trainer-load" element={<TrainerLoadPage />} />
            <Route path="churn" element={<ChurnPage />} />
            <Route path="sales" element={<SalesPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="orders" element={<OrdersAnalyticsPage />} />
            <Route path="reports" element={<ReportsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

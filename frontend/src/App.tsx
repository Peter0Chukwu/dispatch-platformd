import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { FullPageLoader } from "./components/ui";
import LandingPage from "./pages/LandingPage";
import StyleGuidePage from "./pages/StyleGuidePage";
import LoginPage, { StaffSignInPage } from "./pages/auth/LoginPage";
import RegisterCustomerPage from "./pages/auth/RegisterCustomerPage";
import RegisterRiderPage from "./pages/auth/RegisterRiderPage";
import VerifyPage from "./pages/auth/VerifyPage";
import ForgotPasswordPage from "./pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "./pages/auth/ResetPasswordPage";
import TrackPage from "./pages/TrackPage";
import TermsPage from "./pages/legal/TermsPage";
import PrivacyPage from "./pages/legal/PrivacyPage";
import AcceptInvitePage from "./pages/auth/AcceptInvitePage";
import SettingsPage from "./pages/SettingsPage";
import CustomerHome from "./pages/customer/CustomerHome";
import BookDeliveryPage from "./pages/customer/BookDeliveryPage";
import DeliveriesPage from "./pages/customer/DeliveriesPage";
import DeliveryDetailPage from "./pages/customer/DeliveryDetailPage";
import RiderHome from "./pages/rider/RiderHome";
import RiderOffersPage from "./pages/rider/OffersPage";
import RiderActiveJobPage from "./pages/rider/ActiveJobPage";
import RiderEarningsPage from "./pages/rider/EarningsPage";
import RiderCashOwedPage from "./pages/rider/CashOwedPage";
import RiderDocumentsPage from "./pages/rider/DocumentsPage";
/**
 * The admin screens are loaded on demand: they pull in Recharts, which nobody
 * signing in as a customer or rider should have to download. Each becomes its
 * own chunk instead of doubling the entry bundle.
 */
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const AdminDeliveriesPage = lazy(() => import("./pages/admin/DeliveriesPage"));
const AdminDispatchBoardPage = lazy(() => import("./pages/admin/DispatchBoardPage"));
const AdminRidersPage = lazy(() => import("./pages/admin/RidersPage"));
const AdminCustomersPage = lazy(() => import("./pages/admin/CustomersPage"));
const AdminPricingPage = lazy(() => import("./pages/admin/PricingPage"));
const AdminLocationsPage = lazy(() => import("./pages/admin/LocationsPage"));
const AdminStaffPage = lazy(() => import("./pages/admin/StaffPage"));
const AdminAuditPage = lazy(() => import("./pages/admin/AuditPage"));
const AdminFinancePage = lazy(() => import("./pages/admin/FinancePage"));
const AdminCashPaymentsPage = lazy(() => import("./pages/admin/CashPaymentsPage"));
const AdminLiveMapPage = lazy(() => import("./pages/admin/LiveMapPage"));
const AdminReportsPage = lazy(() => import("./pages/admin/ReportsPage"));
const CustomerWalletPage = lazy(() => import("./pages/customer/WalletPage"));
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequirePermission,
} from "./routes/guards";
import NotFoundPage from "./pages/NotFoundPage";
import { DeliveryChatPage } from './pages/DeliveryChatPage';
import { CallOverlay } from "./components/CallOverlay";
import { MessageNotifier } from "./components/MessageNotifier";

export default function App() {
  return (
    <Suspense fallback={<FullPageLoader label="Loading…" />}>
      {/* Mounted once, above every route: a call follows the person from screen to
          screen instead of dying when they open their wallet mid-conversation. It
          draws nothing unless there is a call. */}
      <CallOverlay />
      {/* Announce a message that arrives on a thread nobody is looking at. */}
      <MessageNotifier />
      <Routes>
        {/* Public */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/styleguide" element={<StyleGuidePage />} />

        {/* Authentication */}
        <Route
          path="/login"
          element={
            <RedirectIfAuthenticated>
              <LoginPage />
            </RedirectIfAuthenticated>
          }
        />
        {/* Staff sign-in — unlinked from the public site. */}
        <Route
          path="/staff"
          element={
            <RedirectIfAuthenticated>
              <StaffSignInPage />
            </RedirectIfAuthenticated>
          }
        />
        <Route
          path="/register"
          element={
            <RedirectIfAuthenticated>
              <RegisterCustomerPage />
            </RedirectIfAuthenticated>
          }
        />
        <Route
          path="/register-rider"
          element={
            <RedirectIfAuthenticated>
              <RegisterRiderPage />
            </RedirectIfAuthenticated>
          }
        />
        {/* `/verify` is the screen; `/verify-email` is kept as an alias because
            links already sitting in people's inboxes were built with that path and
            pointed at a 404 — the reason "the verification link does not work". */}
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/verify-email" element={<VerifyPage />} />
        {/* Staff invitations. Public, because the invitee has no account yet — the
            token in the URL is the credential, and it works exactly once. */}
        <Route
          path="/admin-invite/:token"
          element={
            <RedirectIfAuthenticated>
              <AcceptInvitePage />
            </RedirectIfAuthenticated>
          }
        />
        {/* Public tracking: the share link is the credential, so no auth wrapper. */}
        <Route path="/track/:token" element={<TrackPage />} />
        {/* The two documents the sign-up checkbox points at. Public and reachable
            without an account — a person must be able to read what they are agreeing
            to before creating one. */}
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route
          path="/forgot-password"
          element={
            <RedirectIfAuthenticated>
              <ForgotPasswordPage />
            </RedirectIfAuthenticated>
          }
        />
        <Route
          path="/reset-password"
          element={
            <RedirectIfAuthenticated>
              <ResetPasswordPage />
            </RedirectIfAuthenticated>
          }
        />

        {/* Customer portal */}
        <Route path="/app" element={<RequireAuth audience="CUSTOMER" />}>
          <Route index element={<CustomerHome />} />
          <Route path="book" element={<BookDeliveryPage />} />
          <Route path="deliveries" element={<DeliveriesPage />} />
          <Route path="deliveries/:id" element={<DeliveryDetailPage />} />
          {/* Accepting an offer lands both people in the thread for that job. */}
          <Route path="deliveries/:id/chat" element={<DeliveryChatPage portal="Customer" />} />
          <Route path="wallet" element={<CustomerWalletPage />} />
          <Route path="settings" element={<SettingsPage portal="Customer" />} />
        </Route>

        {/* Rider portal */}
        <Route path="/rider" element={<RequireAuth audience="RIDER" />}>
          <Route index element={<RiderHome />} />
          <Route path="offers" element={<RiderOffersPage />} />
          <Route path="active" element={<RiderActiveJobPage />} />
          <Route path="deliveries/:id/chat" element={<DeliveryChatPage portal="Rider" />} />
          <Route path="earnings" element={<RiderEarningsPage />} />
          {/* The commission he is holding after a cash delivery, and the way out. */}
          <Route path="cash" element={<RiderCashOwedPage />} />
          <Route path="documents" element={<RiderDocumentsPage />} />
          <Route path="settings" element={<SettingsPage portal="Rider" />} />
        </Route>

        {/* Admin portal */}
        <Route path="/admin" element={<RequireAuth audience="ADMIN" />}>
          <Route index element={<AdminHome />} />
          {/* Outside every permission gate: your own profile is yours. */}
          <Route path="settings" element={<SettingsPage portal="Admin" />} />
          {/* Each screen sits behind the permission its API routes demand. */}
          <Route element={<RequirePermission permission="delivery:read" />}>
            <Route path="deliveries" element={<AdminDeliveriesPage />} />
            <Route path="dispatch" element={<AdminDispatchBoardPage />} />
          </Route>
          <Route element={<RequirePermission permission="tracking:read" />}>
            <Route path="map" element={<AdminLiveMapPage />} />
          </Route>
          <Route element={<RequirePermission permission="rider:read" />}>
            <Route path="riders" element={<AdminRidersPage />} />
          </Route>
          <Route element={<RequirePermission permission="customer:read" />}>
            <Route path="customers" element={<AdminCustomersPage />} />
          </Route>
          <Route element={<RequirePermission permission="pricing:read" />}>
            <Route path="pricing" element={<AdminPricingPage />} />
          </Route>
          {/* The saved places list the booking form offers. Same permission as the
            other settings screens: nothing here can move money on its own. */}
          <Route element={<RequirePermission permission="settings:read" />}>
            <Route path="locations" element={<AdminLocationsPage />} />
          </Route>
          <Route element={<RequirePermission permission="staff:read" />}>
            <Route path="staff" element={<AdminStaffPage />} />
          </Route>
          <Route element={<RequirePermission permission="audit:read" />}>
            <Route path="audit" element={<AdminAuditPage />} />
          </Route>
          {/* Every number on the finance screen comes from the ledger, so it sits
            behind the same permission its API routes demand. */}
          <Route element={<RequirePermission permission="finance:read" />}>
            <Route path="finance" element={<AdminFinancePage />} />
        <Route path="finance/cash-payments" element={<AdminCashPaymentsPage />} />
          </Route>
          <Route element={<RequirePermission permission="report:generate" />}>
            <Route path="reports" element={<AdminReportsPage />} />
          </Route>
        </Route>

        <Route
          path="*"
          element={
            <NotFoundPage />
          }
        />
      </Routes>
    </Suspense>
  );
}

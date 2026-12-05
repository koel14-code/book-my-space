import { Suspense, lazy } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  AdminRoute,
  AuthorityRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/components/auth/ProtectedRoute';
import { LoadingState } from '@/components/ui/LoadingState';
import { AuthProvider } from '@/context/AuthContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { MainLayout } from '@/layouts/MainLayout';
import { BookingDetailsPage } from '@/pages/BookingDetailsPage';
import { BookingFormPage } from '@/pages/BookingFormPage';
import { BookingsPage } from '@/pages/BookingsPage';
import { HomePage } from '@/pages/HomePage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SignupPage } from '@/pages/SignupPage';
import { SpaceDetailsPage } from '@/pages/SpaceDetailsPage';
import { SpacesPage } from '@/pages/SpacesPage';

const CampusMapPage = lazy(() => import('@/pages/CampusMapPage'));
const ApprovalsPage = lazy(() =>
  import('@/pages/ApprovalsPage').then((mod) => ({
    default: mod.ApprovalsPage,
  })),
);
const AdminDashboardPage = lazy(() =>
  import('@/pages/AdminDashboardPage').then((mod) => ({
    default: mod.AdminDashboardPage,
  })),
);
const AdminSpacesPage = lazy(() =>
  import('@/pages/AdminSpacesPage').then((mod) => ({
    default: mod.AdminSpacesPage,
  })),
);
const ComponentsPreviewPage = lazy(() =>
  import('@/pages/ComponentsPreviewPage').then((mod) => ({
    default: mod.ComponentsPreviewPage,
  })),
);

/**
 * Root application router configuring public landing, auth routes, and role-protected workspaces.
 */
export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

function AppRoutes() {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();

  return (
    <NotificationProvider>
      <Suspense
        fallback={
          <div className="flex min-h-[60vh] items-center justify-center px-4">
            <LoadingState size="lg" message="Loading campus workspace..." />
          </div>
        }
      >
        <motion.div
          key={location.pathname}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.3,
            ease: 'easeOut',
          }}
        >
          <Routes>
            {/* Public Flagship Landing Route */}
            <Route element={<MainLayout />}>
              <Route path="/" element={<HomePage />} />
            </Route>

            {/* Public Auth Routes */}
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
            </Route>

            {/* Protected Application Routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<MainLayout />}>
                <Route path="/spaces" element={<SpacesPage />} />
                <Route path="/spaces/:id" element={<SpaceDetailsPage />} />
                <Route path="/spaces/:id/book" element={<BookingFormPage />} />
                <Route path="/map" element={<CampusMapPage />} />
                <Route path="/bookings" element={<BookingsPage />} />
                <Route path="/bookings/:id" element={<BookingDetailsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route element={<AuthorityRoute />}>
                  <Route path="/approvals" element={<ApprovalsPage />} />
                </Route>
                <Route element={<AdminRoute />}>
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route path="/admin/spaces" element={<AdminSpacesPage />} />
                </Route>
                {import.meta.env.DEV && (
                  <Route
                    path="/components-preview"
                    element={<ComponentsPreviewPage />}
                  />
                )}
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
        </motion.div>
      </Suspense>
    </NotificationProvider>
  );
}

export default App;

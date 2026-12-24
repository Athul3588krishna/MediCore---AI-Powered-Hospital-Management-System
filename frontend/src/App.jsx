import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import MainLayout from "./layouts/MainLayout";
import DoctorLayout from "./layouts/DoctorLayout";

const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const DoctorLogin = lazy(() => import("./pages/DoctorLogin"));
const DoctorRegister = lazy(() => import("./pages/DoctorRegister"));
const DoctorDashboard = lazy(() => import("./pages/DoctorDashboard"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Doctors = lazy(() => import("./pages/Doctors"));
const Appointments = lazy(() => import("./pages/Appointments"));
const Records = lazy(() => import("./pages/Records"));
const Billing = lazy(() => import("./pages/Billing"));
const Patients = lazy(() => import("./pages/Patients"));
const Profile = lazy(() => import("./pages/Profile"));
const AiAssistant = lazy(() => import("./pages/AiAssistant"));
const CrmPortal = lazy(() => import("./pages/CrmPortal"));
const SupportFeedback = lazy(() => import("./pages/SupportFeedback"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
      Loading...
    </div>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <h1 className="text-4xl font-bold text-slate-900">404</h1>
      <p className="mt-2 text-sm text-slate-600">The page you are looking for does not exist.</p>
      <Link
        to="/"
        className="mt-5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
      >
        Back to Home
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/doctor/login" element={<DoctorLogin />} />
              <Route path="/doctor/register" element={<DoctorRegister />} />

              {/* Dedicated Doctor Portal (/doctor & /doctor/*) */}
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute roles={["doctor"]} redirectTo="/doctor/login">
                    <DoctorLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DoctorDashboard />} />
                <Route path="appointments" element={<Appointments />} />
                <Route path="patients" element={<Patients />} />
                <Route path="records" element={<Records />} />
                <Route path="billing" element={<Billing />} />
                <Route path="crm" element={<CrmPortal />} />
                <Route path="ai-assistant" element={<AiAssistant />} />
                <Route path="profile" element={<Profile />} />
              </Route>

              {/* Patient & Admin Portal */}
              <Route
                element={
                  <ProtectedRoute roles={["patient", "admin"]} redirectTo="/login">
                    <MainLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<Dashboard />} />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute roles={["admin"]} redirectTo="/login">
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/crm"
                  element={
                    <ProtectedRoute roles={["admin"]} redirectTo="/login">
                      <CrmPortal />
                    </ProtectedRoute>
                  }
                />
                <Route path="/doctors" element={<Doctors />} />
                <Route path="/appointments" element={<Appointments />} />
                <Route path="/records" element={<Records />} />
                <Route path="/billing" element={<Billing />} />
                <Route path="/support" element={<SupportFeedback />} />
                <Route
                  path="/patients"
                  element={
                    <ProtectedRoute roles={["admin"]} redirectTo="/login">
                      <Patients />
                    </ProtectedRoute>
                  }
                />
                <Route path="/profile" element={<Profile />} />
                <Route path="/ai-assistant" element={<AiAssistant />} />
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

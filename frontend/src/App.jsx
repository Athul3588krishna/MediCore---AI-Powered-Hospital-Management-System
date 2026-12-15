import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import MainLayout from "./layouts/MainLayout";
import DoctorLayout from "./layouts/DoctorLayout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import DoctorLogin from "./pages/DoctorLogin";
import DoctorRegister from "./pages/DoctorRegister";
import DoctorDashboard from "./pages/DoctorDashboard";
import Dashboard from "./pages/Dashboard";
import Doctors from "./pages/Doctors";
import Appointments from "./pages/Appointments";
import Records from "./pages/Records";
import Billing from "./pages/Billing";
import Patients from "./pages/Patients";
import Profile from "./pages/Profile";
import AiAssistant from "./pages/AiAssistant";
import CrmPortal from "./pages/CrmPortal";
import SupportFeedback from "./pages/SupportFeedback";
import AdminDashboard from "./pages/AdminDashboard";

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
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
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
      </BrowserRouter>
    </AuthProvider>
  );
}

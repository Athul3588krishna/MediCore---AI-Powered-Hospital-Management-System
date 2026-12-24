import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bot,
  Calendar,
  FileText,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Stethoscope,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "../components/NotificationBell";

const doctorNavItems = [
  { to: "/doctor", label: "Workspace", icon: LayoutDashboard, end: true },
  { to: "/doctor/appointments", label: "Appointments", icon: Calendar },
  { to: "/doctor/patients", label: "Patients", icon: Users },
  { to: "/doctor/records", label: "Records", icon: FileText },
  { to: "/doctor/billing", label: "Billing", icon: Receipt },
  { to: "/doctor/crm", label: "CRM", icon: HeartHandshake },
  { to: "/doctor/ai-assistant", label: "AI Assistant", icon: Bot },
  { to: "/doctor/profile", label: "My Schedule", icon: UserCircle },
];

export default function DoctorLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/doctor/login");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-800 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/doctor" className="flex items-center gap-2 text-lg font-bold text-teal-400">
            <Stethoscope className="h-6 w-6" />
            <span>MediCore MD</span>
            <span className="rounded bg-teal-500/20 px-2 py-0.5 text-[11px] font-medium text-teal-300">
              Doctor Portal
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {doctorNavItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-teal-600 text-white"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {user && <NotificationBell dark />}
            {user && (
              <span className="hidden text-sm text-slate-300 sm:inline">
                {user.name}
              </span>
            )}
            <button
              onClick={handleLogout}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800 sm:flex"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle doctor menu"
              className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-800 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 lg:hidden">
            <nav className="grid gap-1">
              {doctorNavItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? "bg-teal-600 text-white" : "text-slate-300 hover:bg-slate-800"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </NavLink>
              ))}
              <button
                onClick={handleLogout}
                className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-400 hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

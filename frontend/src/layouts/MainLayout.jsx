import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bot,
  Calendar,
  FileText,
  HeartHandshake,
  LogOut,
  Menu,
  MessageSquareHeart,
  Receipt,
  Stethoscope,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "../components/NotificationBell";

const baseNavItems = [
  { to: "/dashboard", label: "Dashboard", icon: Activity, roles: ["patient"] },
  { to: "/admin", label: "Analytics", icon: BarChart3, roles: ["admin"] },
  { to: "/crm", label: "CRM", icon: HeartHandshake, roles: ["admin"] },
  { to: "/doctors", label: "Doctors", icon: Stethoscope },
  { to: "/appointments", label: "Appointments", icon: Calendar },
  { to: "/records", label: "Records", icon: FileText },
  { to: "/billing", label: "Billing", icon: Receipt },
  { to: "/support", label: "Support", icon: MessageSquareHeart, roles: ["patient"] },
  { to: "/patients", label: "Patients", icon: Users, roles: ["admin"] },
  { to: "/ai-assistant", label: "AI Assistant", icon: Bot },
  { to: "/profile", label: "Profile", icon: UserCircle },
];

export default function MainLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = baseNavItems
    .filter((item) => !item.roles || (user && item.roles.includes(user.role)))
    .map((item) =>
      item.to === "/appointments" && user?.role === "admin" ? { ...item, label: "Scheduling" } : item
    );

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-teal-700">
            <Activity className="h-6 w-6" />
            <span>MediCore AI</span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {visibleNav.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-teal-50 text-teal-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {user && <NotificationBell />}
            {user && (
              <span className="hidden text-sm text-slate-600 sm:inline">
                {user.name}{" "}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs capitalize">{user.role}</span>
              </span>
            )}
            <button
              onClick={handleLogout}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:flex"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
            <nav className="grid gap-1">
              {visibleNav.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? "bg-teal-50 text-teal-700" : "text-slate-700 hover:bg-slate-100"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </NavLink>
              ))}
              <button
                onClick={handleLogout}
                className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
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

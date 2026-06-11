import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import {
  LayoutDashboard, Wallet, Target, TrendingUp, Plane, MessageCircle,
  CalendarDays, Settings as SettingsIcon, Moon, Sun, LogOut, Menu, X, FileText
} from "lucide-react";
import { useState } from "react";
import NotificationsBell from "@/components/atlas/NotificationsBell";
import useIdleLogout from "@/hooks/useIdleLogout";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/money", label: "Money", icon: Wallet },
  { to: "/planning", label: "Planning", icon: Target },
  { to: "/wealth", label: "Wealth", icon: TrendingUp },
  { to: "/plan", label: "Plan", icon: CalendarDays },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/travel", label: "Travel", icon: Plane },
  { to: "/assistant", label: "AI Assistant", icon: MessageCircle },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  // Strict 20-minute idle auto-logout
  useIdleLogout({
    timeoutMs: 20 * 60 * 1000,
    onIdle: async () => {
      await logout();
      navigate("/login", { replace: true });
    },
  });

  const onLogout = async () => {
    await logout();
    navigate("/login");
  };

  const SideNav = (
    <nav className="flex flex-col gap-1 px-3">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          data-testid={`nav-${to.slice(1)}`}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all ${
              isActive
                ? "bg-foreground text-background font-semibold"
                : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            }`
          }
        >
          <Icon size={18} strokeWidth={1.75} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex">
      {/* Sidebar — desktop */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col py-6 border-r border-border/60 sticky top-0 h-screen">
        <Link to="/dashboard" className="px-6 mb-8 flex items-center gap-2" data-testid="logo-link">
          <div className="w-9 h-9 rounded-xl bg-foreground flex items-center justify-center">
            <span className="text-background font-display font-bold text-lg">A</span>
          </div>
          <div>
            <div className="font-display font-bold text-lg leading-none">Atlas</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Finance</div>
          </div>
        </Link>
        {SideNav}
        <div className="mt-auto px-3 pt-4">
          <div className="glass rounded-2xl p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-foreground/10 flex items-center justify-center font-semibold">
              {(user?.name || user?.email || "?").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium truncate">{user?.name || user?.email}</div>
              <div className="text-xs text-muted-foreground truncate">{user?.email}</div>
            </div>
            <button
              data-testid="logout-btn"
              onClick={onLogout}
              className="p-2 rounded-lg hover:bg-foreground/10 text-muted-foreground hover:text-foreground transition"
              title="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile sheet */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md" onClick={() => setOpen(false)}>
          <aside className="absolute left-0 top-0 bottom-0 w-72 glass py-6 flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 mb-6 flex items-center justify-between">
              <span className="font-display font-bold text-lg">Atlas Finance</span>
              <button onClick={() => setOpen(false)}><X size={20} /></button>
            </div>
            {SideNav}
            <button
              data-testid="mobile-logout-btn"
              onClick={onLogout}
              className="mx-3 mt-6 flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-muted-foreground hover:bg-foreground/5"
            >
              <LogOut size={18} /> Sign out
            </button>
          </aside>
        </div>
      )}

      {/* Main */}
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 glass border-b border-border/60 px-4 md:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-2" onClick={() => setOpen(true)} data-testid="open-menu-btn">
              <Menu size={20} />
            </button>
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Welcome back</div>
              <div className="font-display text-xl font-semibold leading-tight">{user?.name || "Atlas"}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationsBell />
            <button
              data-testid="theme-toggle"
              onClick={toggle}
              className="p-2.5 rounded-full hover:bg-foreground/5 transition"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        <div className="flex-1 px-4 md:px-8 py-6 md:py-8">{children}</div>
      </main>
    </div>
  );
}

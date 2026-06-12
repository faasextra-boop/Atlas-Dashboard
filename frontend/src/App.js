import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { PrefsProvider } from "@/contexts/PrefsContext";
import { api } from "@/lib/api";

import AppShell from "@/components/AppShell";
import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import ResetPassword from "@/pages/ResetPassword";
import Dashboard from "@/pages/Dashboard";
import Money from "@/pages/Money";
import Planning from "@/pages/Planning";
import Wealth from "@/pages/Wealth";
import Travel from "@/pages/Travel";
import Assistant from "@/pages/Assistant";
import Plan from "@/pages/Plan";
import Reports from "@/pages/Reports";
import Settings from "@/pages/Settings";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH

function AuthCallback() {
  const navigate = useNavigate();
  useEffect(() => {
    const hash = window.location.hash;
    const sid = new URLSearchParams(hash.replace("#", "")).get("session_id");
    if (!sid) { navigate("/login"); return; }
    (async () => {
      try {
        const { data } = await api.post("/auth/session", { session_id: sid });
        if (data?.access_token) {
          // Store 16-hour session JWT in localStorage (handled by lib/api setAuthToken)
          const exp = Date.now() + 16 * 60 * 60 * 1000;
          localStorage.setItem("atlas-auth-token", data.access_token);
          localStorage.setItem("atlas-auth-expiry", String(exp));
        }
        window.location.replace("/dashboard");
      } catch {
        navigate("/login");
      }
    })();
  }, [navigate]);
  return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Finishing sign-in…
    </div>
  );
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Loading Atlas…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function PublicOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRouter() {
  const location = useLocation();
  if (location.hash?.includes("session_id=")) return <AuthCallback />;
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/dashboard" element={<Protected><AppShell><Dashboard /></AppShell></Protected>} />
      <Route path="/money" element={<Protected><AppShell><Money /></AppShell></Protected>} />
      <Route path="/planning" element={<Protected><AppShell><Planning /></AppShell></Protected>} />
      <Route path="/wealth" element={<Protected><AppShell><Wealth /></AppShell></Protected>} />
      <Route path="/travel" element={<Protected><AppShell><Travel /></AppShell></Protected>} />
      <Route path="/plan" element={<Protected><AppShell><Plan /></AppShell></Protected>} />
      <Route path="/reports" element={<Protected><AppShell><Reports /></AppShell></Protected>} />
      <Route path="/assistant" element={<Protected><AppShell><Assistant /></AppShell></Protected>} />
      <Route path="/settings" element={<Protected><AppShell><Settings /></AppShell></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <PrefsProvider>
          <BrowserRouter>
            <AppRouter />
            <Toaster richColors position="top-right" />
          </BrowserRouter>
        </PrefsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

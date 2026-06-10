import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { api } from "@/lib/api";

import AppShell from "@/components/AppShell";
import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Accounts from "@/pages/Accounts";
import Transactions from "@/pages/Transactions";
import Budgets from "@/pages/Budgets";
import Recurring from "@/pages/Recurring";
import Investments from "@/pages/Investments";
import Goals from "@/pages/Goals";
import Travel from "@/pages/Travel";
import Assistant from "@/pages/Assistant";
import CashFlow from "@/pages/CashFlow";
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
        await api.post("/auth/session", { session_id: sid });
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
      <Route path="/dashboard" element={<Protected><AppShell><Dashboard /></AppShell></Protected>} />
      <Route path="/accounts" element={<Protected><AppShell><Accounts /></AppShell></Protected>} />
      <Route path="/transactions" element={<Protected><AppShell><Transactions /></AppShell></Protected>} />
      <Route path="/budgets" element={<Protected><AppShell><Budgets /></AppShell></Protected>} />
      <Route path="/recurring" element={<Protected><AppShell><Recurring /></AppShell></Protected>} />
      <Route path="/investments" element={<Protected><AppShell><Investments /></AppShell></Protected>} />
      <Route path="/cash-flow" element={<Protected><AppShell><CashFlow /></AppShell></Protected>} />
      <Route path="/goals" element={<Protected><AppShell><Goals /></AppShell></Protected>} />
      <Route path="/travel" element={<Protected><AppShell><Travel /></AppShell></Protected>} />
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
        <BrowserRouter>
          <AppRouter />
          <Toaster richColors position="top-right" />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Sparkles, LayoutDashboard } from "lucide-react";
import { useEffect, useState } from "react";
import CategoryManager from "@/components/atlas/CategoryManager";

const WIDGETS = [
  { k: "net_worth", l: "Net Worth & history" },
  { k: "allocation", l: "Assets allocation pie" },
  { k: "monthly_spending", l: "Monthly spending" },
  { k: "runway", l: "Cash runway" },
  { k: "upcoming_bills", l: "Upcoming bills" },
  { k: "spending_by_category", l: "Spending by category" },
];

export default function Settings() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = useState(null);

  useEffect(() => { api.get("/preferences").then((r) => setPrefs(r.data)); }, []);

  const toggleWidget = async (k) => {
    if (!prefs) return;
    const has = prefs.dashboard_widgets.includes(k);
    const next = has ? prefs.dashboard_widgets.filter((x) => x !== k) : [...prefs.dashboard_widgets, k];
    setPrefs({ ...prefs, dashboard_widgets: next });
    try {
      await api.put("/preferences", { dashboard_widgets: next });
    } catch { toast.error("Could not save"); }
  };

  const reseed = async () => {
    try {
      await api.post("/seed/demo");
      toast.success("Demo loaded (if empty)");
    } catch { toast.error("Could not seed"); }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">Personalize Atlas.</p>
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Profile</div>
        <div className="mt-3 flex items-center gap-4">
          {user?.picture ? (
            <img src={user.picture} alt="" className="w-14 h-14 rounded-full" />
          ) : (
            <div className="w-14 h-14 rounded-full bg-foreground/10 flex items-center justify-center font-semibold text-xl">
              {(user?.name || user?.email || "?").charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <div className="font-semibold">{user?.name || "—"}</div>
            <div className="text-sm text-muted-foreground">{user?.email}</div>
            <div className="text-xs text-muted-foreground mt-0.5">Signed in via {user?.provider || "email"}</div>
          </div>
        </div>
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Theme</div>
        <div className="mt-3 flex gap-2">
          {["light", "dark"].map((t) => (
            <button
              key={t} onClick={() => setTheme(t)}
              data-testid={`theme-${t}-btn`}
              className={`px-4 py-2 rounded-full border border-border text-sm capitalize ${theme === t ? "bg-foreground text-background" : "hover:bg-foreground/5"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground flex items-center gap-2">
          <LayoutDashboard size={12} /> Dashboard widgets
        </div>
        <p className="text-sm text-muted-foreground mt-1">Choose which cards appear on your dashboard.</p>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2">
          {WIDGETS.map((w) => {
            const on = prefs?.dashboard_widgets?.includes(w.k);
            return (
              <button
                key={w.k}
                onClick={() => toggleWidget(w.k)}
                data-testid={`widget-toggle-${w.k}`}
                className={`text-sm px-4 py-3 rounded-xl border text-left transition ${
                  on ? "border-foreground bg-foreground/5" : "border-border hover:bg-foreground/5"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>{w.l}</span>
                  <span className={`w-2.5 h-2.5 rounded-full ${on ? "bg-[#30D158]" : "bg-foreground/20"}`} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="glass rounded-3xl p-6">
        <CategoryManager />
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Currency & locale</div>
        <div className="mt-2 text-sm">EUR (€) · Dutch (nl-NL) — currently fixed for v1.</div>
      </div>

      <div className="glass rounded-3xl p-6 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="font-semibold flex items-center gap-2"><Sparkles size={16} /> Try demo data</div>
          <div className="text-sm text-muted-foreground">Loads a sample Dutch student profile (skipped if you have accounts).</div>
        </div>
        <button onClick={reseed} className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium text-sm">Load demo</button>
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Account</div>
        <button data-testid="settings-logout-btn" onClick={logout} className="mt-3 px-4 py-2.5 rounded-full border border-border hover:bg-foreground/5 text-sm">
          Sign out
        </button>
      </div>
    </div>
  );
}

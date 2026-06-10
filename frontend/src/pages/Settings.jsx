import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import CategoryManager from "@/components/atlas/CategoryManager";

export default function Settings() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();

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
        <div className="text-xs text-muted-foreground mt-3">Tip: customize dashboard widgets directly from the Dashboard with the "Customize" button.</div>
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

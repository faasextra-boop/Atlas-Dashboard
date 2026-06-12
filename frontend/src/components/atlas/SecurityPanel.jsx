import { useEffect, useState } from "react";
import { api, getAuthToken } from "@/lib/api";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";
import { useAuth } from "@/contexts/AuthContext";
import {
  ShieldCheck, ShieldOff, KeyRound, Download, Upload, Trash2,
  Clock, Copy, Monitor, Smartphone, Tablet, LogOut,
} from "lucide-react";

// ---------------------------------------------------------------------
//  Security panel — 2FA, password change, encrypted export/restore,
//  audit log, account deletion. Mounted inside /settings.
// ---------------------------------------------------------------------

export default function SecurityPanel() {
  const [tab, setTab] = useState("2fa");

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-1">Security</div>
        <div className="font-display text-2xl font-bold">Account &amp; privacy</div>
        <p className="text-sm text-muted-foreground mt-1">
          Two-factor authentication, encrypted backups, activity log and account deletion.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 glass rounded-full w-fit">
        {[
          { k: "2fa", l: "Two-factor" },
          { k: "password", l: "Password" },
          { k: "devices", l: "Devices" },
          { k: "backup", l: "Encrypted backup" },
          { k: "audit", l: "Activity log" },
          { k: "danger", l: "Danger zone" },
        ].map((t) => (
          <button
            key={t.k}
            data-testid={`sec-tab-${t.k}`}
            onClick={() => setTab(t.k)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${
              tab === t.k ? "bg-foreground text-background" : "hover:bg-foreground/5"
            }`}
          >{t.l}</button>
        ))}
      </div>

      {tab === "2fa" && <TwoFactorTab />}
      {tab === "password" && <PasswordTab />}
      {tab === "devices" && <DevicesTab />}
      {tab === "backup" && <BackupTab />}
      {tab === "audit" && <AuditTab />}
      {tab === "danger" && <DangerTab />}
    </div>
  );
}

// ----------------- 2FA -----------------
function TwoFactorTab() {
  const [status, setStatus] = useState(null);
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [enroll, setEnroll] = useState(null);     // {provisioning_uri, secret, qr_png_base64}
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState(null);
  const [disablePwd, setDisablePwd] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const loadStatus = async () => {
    try {
      const { data } = await api.get("/auth/2fa/status");
      setStatus(data);
    } catch (e) { toast.error(apiErr(e)); }
  };
  useEffect(() => { loadStatus(); }, []);

  const startEnroll = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/auth/2fa/enroll", { password: pwd });
      setEnroll(data);
      setPwd("");
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/auth/2fa/verify", { code });
      setBackupCodes(data.backup_codes);
      setEnroll(null);
      setCode("");
      toast.success("Two-factor authentication enabled");
      loadStatus();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  const disable = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/2fa/disable", { password: disablePwd, code: disableCode });
      toast.success("Two-factor authentication disabled");
      setDisablePwd(""); setDisableCode("");
      loadStatus();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  if (!status) return <div className="glass rounded-3xl p-6 text-sm text-muted-foreground">Loading…</div>;

  // After-verify backup-codes screen
  if (backupCodes) {
    return (
      <div className="glass rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#30D158]">
          <ShieldCheck size={18} /> <span className="font-semibold">Two-factor authentication enabled</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Save these one-time <strong>backup codes</strong> somewhere safe (password manager, encrypted note).
          Each code can be used <strong>once</strong> if you lose your authenticator. We won&apos;t show them again.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {backupCodes.map((c) => (
            <code key={c} className="px-3 py-2 rounded-lg bg-foreground/5 text-sm text-center tabular tracking-wider">{c}</code>
          ))}
        </div>
        <div className="flex gap-2 flex-wrap pt-2">
          <button
            data-testid="copy-backup-codes"
            onClick={() => { navigator.clipboard.writeText(backupCodes.join("\n")); toast.success("Copied"); }}
            className="px-4 py-2 rounded-full border border-border text-sm flex items-center gap-2 hover:bg-foreground/5"
          ><Copy size={13} /> Copy all</button>
          <button onClick={() => setBackupCodes(null)} className="px-4 py-2 rounded-full bg-foreground text-background text-sm">
            I&apos;ve saved them
          </button>
        </div>
      </div>
    );
  }

  // Enrolled
  if (status.enabled) {
    return (
      <div className="glass rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[#30D158]">
            <ShieldCheck size={18} /> <span className="font-semibold">Two-factor authentication is ON</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {status.backup_codes_remaining} backup codes remaining
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Disable 2FA</summary>
          <form onSubmit={disable} className="mt-3 space-y-3">
            <input
              type="password" placeholder="Current password" value={disablePwd}
              onChange={(e) => setDisablePwd(e.target.value)} required
              data-testid="disable-2fa-pwd"
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
            />
            <input
              type="text" placeholder="6-digit code or backup code" value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)} required
              data-testid="disable-2fa-code"
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border tabular tracking-widest text-center"
            />
            <button
              data-testid="disable-2fa-btn"
              disabled={busy}
              className="px-4 py-2 rounded-full border border-[#FF453A] text-[#FF453A] text-sm flex items-center gap-2 hover:bg-[#FF453A]/10"
            ><ShieldOff size={14} /> {busy ? "Disabling…" : "Disable 2FA"}</button>
          </form>
        </details>
      </div>
    );
  }

  // Pending enrollment (QR shown)
  if (enroll) {
    return (
      <div className="glass rounded-3xl p-6 space-y-4">
        <div className="font-semibold">Scan with your authenticator app</div>
        <p className="text-sm text-muted-foreground">
          Apps that work: Google Authenticator, Authy, 1Password, Bitwarden, iOS built-in Passwords, etc.
        </p>
        <div className="flex flex-col md:flex-row items-center gap-6">
          <img src={enroll.qr_png_base64} alt="2FA QR code" className="w-48 h-48 rounded-2xl border border-border bg-white" />
          <div className="space-y-2 text-sm">
            <div className="text-muted-foreground">Or type this secret manually:</div>
            <code className="block px-3 py-2 rounded-lg bg-foreground/5 break-all tabular">{enroll.secret}</code>
          </div>
        </div>
        <form onSubmit={verify} className="space-y-2 pt-2">
          <div className="text-sm font-semibold">Enter the current 6-digit code from the app:</div>
          <input
            data-testid="verify-2fa-code"
            type="text" inputMode="numeric" placeholder="123456"
            value={code} onChange={(e) => setCode(e.target.value)} required
            className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border tabular tracking-widest text-center"
          />
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={() => setEnroll(null)} className="px-4 py-2 rounded-full hover:bg-foreground/5 text-sm">Cancel</button>
            <button data-testid="confirm-2fa-btn" disabled={busy} className="px-4 py-2 rounded-full bg-foreground text-background text-sm">
              {busy ? "Verifying…" : "Verify & enable"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Not enabled
  return (
    <div className="glass rounded-3xl p-6 space-y-4">
      <div className="text-sm text-muted-foreground">
        Add a second sign-in step using an authenticator app. Once enabled, signing in will require both your password
        and a 6-digit code that refreshes every 30 seconds. Highly recommended.
      </div>
      <form onSubmit={startEnroll} className="space-y-3">
        <input
          type="password" placeholder="Confirm your password to begin"
          value={pwd} onChange={(e) => setPwd(e.target.value)} required
          data-testid="enroll-2fa-pwd"
          className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
        />
        <button
          data-testid="enroll-2fa-btn"
          disabled={busy}
          className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2"
        ><ShieldCheck size={14} /> {busy ? "Loading…" : "Enable two-factor authentication"}</button>
      </form>
    </div>
  );
}

// ----------------- Password change -----------------
function PasswordTab() {
  const [cur, setCur] = useState("");
  const [neu, setNeu] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/password", { current_password: cur, new_password: neu });
      toast.success("Password changed");
      setCur(""); setNeu("");
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="glass rounded-3xl p-6 space-y-3">
      <p className="text-sm text-muted-foreground">Use a unique password — at least 8 characters.</p>
      <input
        type="password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} required
        data-testid="pwd-cur"
        className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
      />
      <input
        type="password" placeholder="New password (min. 8 chars)" value={neu} onChange={(e) => setNeu(e.target.value)} required minLength={8}
        data-testid="pwd-new"
        className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
      />
      <button data-testid="pwd-change-btn" disabled={busy} className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2">
        <KeyRound size={14} /> {busy ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}

// ----------------- Encrypted backup -----------------
function BackupTab() {
  const [exportPwd, setExportPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [restorePwd, setRestorePwd] = useState("");
  const [restoreMode, setRestoreMode] = useState("merge");

  const exportNow = async (e) => {
    e.preventDefault();
    if (exportPwd.length < 8) { toast.error("Pick a password (8+ chars)"); return; }
    setBusy(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`${api.defaults.baseURL}/export/encrypted`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ password: exportPwd }),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `atlas-backup-${new Date().toISOString().slice(0,10)}.atlas`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      toast.success("Backup downloaded. Keep it safe!");
      setExportPwd("");
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  const restore = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("Choose a .atlas file"); return; }
    if (restoreMode === "replace" &&
        !window.confirm("REPLACE will DELETE all your current data before restoring. Are you sure?")) return;
    setBusy(true);
    try {
      const token = getAuthToken();
      const fd = new FormData();
      fd.append("file", file);
      fd.append("password", restorePwd);
      fd.append("mode", restoreMode);
      const res = await fetch(`${api.defaults.baseURL}/export/restore`, {
        method: "POST",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Restore failed");
      const total = Object.values(data.inserted || {}).reduce((a, b) => a + b, 0);
      toast.success(`Restored ${total} records (${restoreMode}). Refresh to see your data.`);
      setFile(null); setRestorePwd("");
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={exportNow} className="glass rounded-3xl p-6 space-y-3">
        <div className="font-semibold flex items-center gap-2"><Download size={16} /> Encrypted backup</div>
        <p className="text-sm text-muted-foreground">
          Downloads a single <code>.atlas</code> file containing every record on your account, encrypted with a password of your choice
          (AES-128 + HMAC, PBKDF2-SHA256 480k iterations). Without the password the file is unreadable — even to us.
        </p>
        <input
          type="password" placeholder="Backup password (min. 8 chars)" value={exportPwd}
          onChange={(e) => setExportPwd(e.target.value)} required minLength={8}
          data-testid="backup-export-pwd"
          className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
        />
        <button data-testid="backup-export-btn" disabled={busy} className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2">
          <Download size={14} /> {busy ? "Encrypting…" : "Download encrypted backup"}
        </button>
      </form>

      <form onSubmit={restore} className="glass rounded-3xl p-6 space-y-3">
        <div className="font-semibold flex items-center gap-2"><Upload size={16} /> Restore from backup</div>
        <p className="text-sm text-muted-foreground">
          Upload a previous <code>.atlas</code> file. <strong>Merge</strong> upserts records (existing rows with the same id are
          overwritten). <strong>Replace</strong> wipes your current data first.
        </p>
        <input
          type="file" accept=".atlas,application/octet-stream"
          onChange={(e) => setFile(e.target.files?.[0] || null)} required
          data-testid="backup-restore-file"
          className="w-full text-sm"
        />
        <input
          type="password" placeholder="Backup password"
          value={restorePwd} onChange={(e) => setRestorePwd(e.target.value)} required
          data-testid="backup-restore-pwd"
          className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
        />
        <div className="flex gap-2">
          {["merge", "replace"].map((m) => (
            <button key={m} type="button" onClick={() => setRestoreMode(m)}
              data-testid={`backup-mode-${m}`}
              className={`px-3 py-1.5 rounded-full text-xs font-medium ${restoreMode === m ? "bg-foreground text-background" : "border border-border hover:bg-foreground/5"}`}>
              {m}
            </button>
          ))}
        </div>
        <button data-testid="backup-restore-btn" disabled={busy} className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2">
          <Upload size={14} /> {busy ? "Restoring…" : "Restore"}
        </button>
      </form>
    </div>
  );
}

// Tiny device-class icon
function DeviceIcon({ ua }) {
  const s = (ua || "").toLowerCase();
  if (s.includes("iphone") || s.includes("android")) return <Smartphone size={16} className="text-muted-foreground" />;
  if (s.includes("ipad") || s.includes("tablet")) return <Tablet size={16} className="text-muted-foreground" />;
  return <Monitor size={16} className="text-muted-foreground" />;
}

// ----------------- Devices / active sessions -----------------
function DevicesTab() {
  const { logout } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/sessions");
      setItems(Array.isArray(data) ? data : []);
    } catch (e) { toast.error(apiErr(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const revokeOne = async (sess) => {
    if (sess.is_current) {
      if (!window.confirm("This is the device you're on right now. Revoke and sign out?")) return;
    }
    setBusy(sess.sid);
    try {
      await api.post(`/sessions/${sess.sid}/revoke`);
      if (sess.is_current) {
        await logout();
        window.location.replace("/login");
        return;
      }
      toast.success("Device revoked");
      load();
    } catch (e) { toast.error(apiErr(e)); }
    finally { setBusy(null); }
  };

  const revokeOthers = async () => {
    if (!window.confirm("Sign out every other device? You'll stay signed in here.")) return;
    setBusy("others");
    try {
      const { data } = await api.post("/sessions/revoke_others");
      toast.success(`Signed out ${data.revoked} other ${data.revoked === 1 ? "device" : "devices"}`);
      load();
    } catch (e) { toast.error(apiErr(e)); }
    finally { setBusy(null); }
  };

  const Icon = DeviceIcon;

  return (
    <div className="glass rounded-3xl p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="font-semibold flex items-center gap-2"><Monitor size={16} /> Active devices</div>
          <p className="text-sm text-muted-foreground mt-1">
            Every browser/device you&apos;re signed in on. Sessions last 16 hours.
          </p>
        </div>
        {items.filter((x) => !x.is_current).length > 0 && (
          <button
            data-testid="revoke-others-btn"
            onClick={revokeOthers}
            disabled={busy === "others"}
            className="px-3 py-1.5 rounded-full border border-border text-xs font-medium hover:bg-foreground/5 flex items-center gap-1.5 disabled:opacity-50"
          >
            <LogOut size={12} /> {busy === "others" ? "Signing out…" : "Sign out other devices"}
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-6 text-sm text-muted-foreground text-center">Loading…</div>
      ) : items.length === 0 ? (
        <div className="py-6 text-sm text-muted-foreground text-center">No active devices.</div>
      ) : (
        <ul className="divide-y divide-border/40">
          {items.map((s) => (
            <li key={s.sid} data-testid={`device-${s.sid}`} className="py-3 flex items-center gap-3">
              <Icon ua={s.user_agent} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium flex items-center gap-2">
                  {s.device_label || "Unknown device"}
                  {s.is_current && (
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30">
                      This device
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {s.ip ? `IP ${s.ip} · ` : ""}signed in {fmtTime(s.created_at)} · last active {fmtTime(s.last_seen_at)}
                </div>
              </div>
              <button
                data-testid={`revoke-${s.sid}`}
                onClick={() => revokeOne(s)}
                disabled={busy === s.sid}
                className="px-3 py-1.5 rounded-full text-xs font-medium hover:bg-[#FF453A]/10 text-[#FF453A] disabled:opacity-50"
              >
                {busy === s.sid ? "Revoking…" : (s.is_current ? "Sign out" : "Revoke")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ----------------- Audit log -----------------
function AuditTab() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/audit?limit=200");
        setItems(Array.isArray(data) ? data : []);
      } catch (e) { toast.error(apiErr(e)); }
      finally { setLoading(false); }
    })();
  }, []);

  return (
    <div className="glass rounded-3xl p-6">
      <div className="font-semibold flex items-center gap-2"><Clock size={16} /> Recent activity</div>
      <p className="text-sm text-muted-foreground mt-1 mb-4">Sign-ins, security changes, exports and other privileged events. We keep the last 1,000.</p>
      {loading ? (
        <div className="py-6 text-sm text-muted-foreground text-center">Loading…</div>
      ) : items.length === 0 ? (
        <div className="py-6 text-sm text-muted-foreground text-center">No events recorded yet.</div>
      ) : (
        <ul className="divide-y divide-border/40">
          {items.map((it, i) => (
            <li key={i} data-testid={`audit-row-${i}`} className="py-2.5 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium flex items-center gap-2">
                  {it.event_kind.endsWith("_fail") ? (
                    <span className="text-[#FF453A]">●</span>
                  ) : it.event_kind.startsWith("2fa") || it.event_kind === "password_change" || it.event_kind === "export_encrypted" || it.event_kind === "restore_encrypted" ? (
                    <span className="text-[#FF9F0A]">●</span>
                  ) : (
                    <span className="text-[#30D158]">●</span>
                  )}
                  {it.label || it.event_kind}
                </div>
                {(it.ip || it.user_agent) && (
                  <div className="text-xs text-muted-foreground mt-0.5 truncate">
                    {it.ip} · {(it.user_agent || "").slice(0, 80)}
                  </div>
                )}
              </div>
              <div className="text-xs text-muted-foreground tabular shrink-0">{fmtTime(it.created_at)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function fmtTime(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString([], { day: "2-digit", month: "short" }) + " · " +
           d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch { return iso; }
}

// ----------------- Danger zone -----------------
function DangerTab() {
  const { logout } = useAuth();
  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const del = async (e) => {
    e.preventDefault();
    if (confirm !== "DELETE") { toast.error("Type DELETE to confirm"); return; }
    if (!window.confirm("This permanently deletes your account and all data. Continue?")) return;
    setBusy(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`${api.defaults.baseURL}/auth/account`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ password: pwd, confirm }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.detail || "Could not delete account");
      }
      toast.success("Account deleted. Goodbye.");
      await logout();
      window.location.replace("/");
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={del} className="glass rounded-3xl p-6 space-y-3 border border-[#FF453A]/30">
      <div className="font-semibold text-[#FF453A] flex items-center gap-2"><Trash2 size={16} /> Delete account</div>
      <p className="text-sm text-muted-foreground">
        This <strong>permanently deletes</strong> every account, transaction, budget, goal, holding, recurring bill,
        trip, calendar token and audit-log entry tied to your user. There is no undo.
        Consider downloading an encrypted backup first.
      </p>
      <input
        type="password" placeholder="Current password" value={pwd} onChange={(e) => setPwd(e.target.value)} required
        data-testid="delete-pwd"
        className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border"
      />
      <input
        type="text" placeholder='Type "DELETE" to confirm' value={confirm} onChange={(e) => setConfirm(e.target.value)} required
        data-testid="delete-confirm"
        className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-[#FF453A]/40 tracking-widest text-center"
      />
      <button
        data-testid="delete-account-btn"
        disabled={busy || confirm !== "DELETE"}
        className="px-4 py-2 rounded-full bg-[#FF453A] text-white text-sm font-medium flex items-center gap-2 disabled:opacity-50"
      >
        <Trash2 size={14} /> {busy ? "Deleting…" : "Permanently delete my account"}
      </button>
    </form>
  );
}

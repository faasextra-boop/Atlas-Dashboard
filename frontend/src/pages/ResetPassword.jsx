import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";

export default function ResetPassword() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [token, setToken] = useState("");
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = params.get("token") || "";
    setToken(t);
  }, [params]);

  const submit = async (e) => {
    e.preventDefault();
    if (!token) { toast.error("Missing reset token"); return; }
    if (pwd.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    if (pwd !== pwd2) { toast.error("Passwords don't match"); return; }
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, new_password: pwd });
      setDone(true);
      toast.success("Password updated. You can sign in now.");
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="glass rounded-3xl p-8 w-full max-w-md text-center space-y-4">
          <ShieldCheck size={48} className="mx-auto text-[#30D158]" />
          <h1 className="font-display text-2xl font-bold">Password updated</h1>
          <p className="text-sm text-muted-foreground">
            Your old sessions have all been signed out. Use your new password to sign in.
          </p>
          <button
            onClick={() => navigate("/login")}
            data-testid="reset-back-to-login"
            className="w-full px-4 py-3 rounded-full bg-foreground text-background font-semibold"
          >
            Go to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <Link to="/" className="inline-flex items-center gap-2 mb-8">
          <div className="w-9 h-9 rounded-xl bg-foreground flex items-center justify-center">
            <span className="text-background font-display font-bold text-lg">A</span>
          </div>
          <span className="font-display font-bold text-lg">Atlas Finance</span>
        </Link>

        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">Choose a new password</h1>
        <p className="text-muted-foreground mt-2">
          You'll be signed out of every other device after this.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-3">
          <div className="relative">
            <input
              data-testid="reset-pwd-1"
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              placeholder="New password (min. 8 characters)"
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              className="w-full px-4 py-3 pr-10 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground"
              tabIndex={-1}
            >
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <input
            data-testid="reset-pwd-2"
            type={showPw ? "text" : "password"}
            required
            minLength={8}
            placeholder="Confirm new password"
            value={pwd2}
            onChange={(e) => setPwd2(e.target.value)}
            className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            data-testid="reset-submit-btn"
            type="submit"
            disabled={busy || !token}
            className="w-full px-4 py-3 rounded-full bg-foreground text-background font-semibold disabled:opacity-60"
          >
            {busy ? "Updating…" : "Set new password"}
          </button>
        </form>

        {!token && (
          <p className="text-sm text-[#FF453A] mt-4">
            This page needs a valid reset link from your email. Open the link directly from the email we sent.
          </p>
        )}

        <div className="mt-6 text-sm text-muted-foreground">
          <Link to="/login" className="text-foreground font-medium hover:underline">
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

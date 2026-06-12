import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";
import { Eye, EyeOff } from "lucide-react";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
const BG = "https://images.pexels.com/photos/7135037/pexels-photo-7135037.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=1080&w=1920";

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("signin"); // or signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false);
  const [totp, setTotp] = useState("");
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);

  const onForgot = async (e) => {
    e.preventDefault();
    if (forgotBusy) return;
    setForgotBusy(true);
    try {
      await api.post("/auth/forgot-password", { email: forgotEmail || email });
      toast.success("If that email is registered, a reset link is on its way.");
      setForgotOpen(false);
      setForgotEmail("");
    } catch (err) {
      toast.error(apiErr(err));
    } finally {
      setForgotBusy(false);
    }
  };

  const onGoogle = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (mode === "signin") {
        await login(email, password, totp || undefined);
        toast.success("Welcome back!");
      } else {
        await register(email, password, name);
        toast.success("Account created");
      }
      navigate("/dashboard");
    } catch (err) {
      const resp = err?.response?.data || {};
      if (resp.needs_2fa) {
        if (!needs2fa) {
          setNeeds2fa(true);
          toast.info("Enter your 6-digit code from your authenticator app");
        } else {
          toast.error("Invalid 2FA code");
        }
      } else {
        toast.error(apiErr(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Visual side */}
      <div className="hidden lg:block relative overflow-hidden">
        <img src={BG} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-black/60 via-black/40 to-black/70" />
        <div className="relative h-full flex flex-col justify-between p-12 text-white">
          <Link to="/" className="flex items-center gap-2 w-fit">
            <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center">
              <span className="text-black font-display font-bold text-lg">A</span>
            </div>
            <div>
              <div className="font-display font-bold text-lg leading-none">Atlas</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-white/70">Finance</div>
            </div>
          </Link>
          <div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-white/70 mb-4">
              Built for life in the Netherlands
            </div>
            <h2 className="font-display text-4xl xl:text-5xl font-bold tracking-tight leading-tight max-w-md">
              Know exactly where every euro goes.
            </h2>
            <p className="mt-4 text-white/70 max-w-md">
              Net worth, budgets, runway and investments — beautifully unified.
            </p>
          </div>
        </div>
      </div>

      {/* Form side */}
      <div className="flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md">
          <Link to="/" className="lg:hidden inline-flex items-center gap-2 mb-8">
            <div className="w-9 h-9 rounded-xl bg-foreground flex items-center justify-center">
              <span className="text-background font-display font-bold text-lg">A</span>
            </div>
            <span className="font-display font-bold text-lg">Atlas Finance</span>
          </Link>

          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
            {mode === "signin" ? "Sign in" : "Create account"}
          </h1>
          <p className="text-muted-foreground mt-2">
            {mode === "signin" ? "Welcome back. Let's check your money." : "Start tracking your finances in seconds."}
          </p>

          <button
            data-testid="google-signin-btn"
            onClick={onGoogle}
            className="mt-8 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-full border border-border hover:bg-foreground/5 transition font-medium"
          >
            <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3c-1.7 4.6-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.5 6.3 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16.1 19 13 24 13c3 0 5.8 1.1 7.9 3l5.7-5.7C34.5 6.3 29.5 4 24 4 16.3 4 9.6 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.4 0 10.3-2.1 14-5.4l-6.5-5.3C29.6 35 26.9 36 24 36c-5.3 0-9.6-3.4-11.3-8L6.1 33C9.4 39.6 16.1 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.3 5.7l6.5 5.3C40.9 35.1 44 30 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Continue with Google
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="flex-1 h-px bg-border" />
            OR EMAIL
            <div className="flex-1 h-px bg-border" />
          </div>

          <form onSubmit={onSubmit} className="space-y-3">
            {mode === "signup" && (
              <input
                data-testid="name-input"
                type="text"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
              />
            )}
            <input
              data-testid="email-input"
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="relative">
              <input
                data-testid="password-input"
                type={showPw ? "text" : "password"}
                required
                minLength={6}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 pr-11 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground"
                tabIndex={-1}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {needs2fa && (
              <div>
                <input
                  data-testid="totp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code or backup code"
                  value={totp}
                  onChange={(e) => setTotp(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring tabular text-center tracking-widest"
                  autoFocus
                />
                <div className="text-xs text-muted-foreground mt-1.5">
                  Two-factor authentication is on for this account.
                </div>
              </div>
            )}
            <button
              data-testid="submit-auth-btn"
              type="submit"
              disabled={busy}
              className="w-full px-4 py-3 rounded-full bg-foreground text-background font-semibold hover:scale-[1.01] active:scale-[0.98] transition disabled:opacity-60"
            >
              {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>

          <div className="mt-6 text-sm text-muted-foreground flex items-center justify-between gap-3 flex-wrap">
            <div>
              {mode === "signin" ? (
                <>New here?{" "}
                  <button data-testid="toggle-signup" onClick={() => setMode("signup")} className="text-foreground font-medium hover:underline">
                    Create an account
                  </button>
                </>
              ) : (
                <>Already have an account?{" "}
                  <button data-testid="toggle-signin" onClick={() => setMode("signin")} className="text-foreground font-medium hover:underline">
                    Sign in
                  </button>
                </>
              )}
            </div>
            {mode === "signin" && (
              <button
                data-testid="forgot-password-link"
                onClick={() => { setForgotEmail(email); setForgotOpen(true); }}
                className="text-foreground/80 hover:text-foreground hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>

      {forgotOpen && (
        <div
          className="fixed inset-0 z-50 bg-foreground/10 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setForgotOpen(false)}
        >
          <form
            onSubmit={onForgot}
            onClick={(e) => e.stopPropagation()}
            className="glass rounded-3xl p-7 w-full max-w-md space-y-4"
          >
            <h2 className="font-display text-2xl font-bold">Reset your password</h2>
            <p className="text-sm text-muted-foreground">
              Enter the email you signed up with. If it's registered, we'll send you a link to reset your password.
              The link expires in 30 minutes.
            </p>
            <input
              data-testid="forgot-email-input"
              type="email"
              required
              placeholder="you@example.com"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForgotOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button
                data-testid="forgot-submit-btn"
                type="submit"
                disabled={forgotBusy}
                className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium disabled:opacity-60"
              >
                {forgotBusy ? "Sending…" : "Send reset link"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

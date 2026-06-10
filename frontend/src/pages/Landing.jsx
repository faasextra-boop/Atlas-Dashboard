import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, Sparkles, LineChart, Wallet } from "lucide-react";

const BG = "https://images.pexels.com/photos/12081339/pexels-photo-12081339.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=1080&w=1920";

export default function Landing() {
  return (
    <div className="min-h-screen relative overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <img src={BG} alt="" className="w-full h-full object-cover opacity-40 dark:opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-b from-background/20 via-background/70 to-background" />
      </div>

      <nav className="px-6 md:px-12 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-foreground flex items-center justify-center">
            <span className="text-background font-display font-bold text-lg">A</span>
          </div>
          <div>
            <div className="font-display font-bold text-lg leading-none">Atlas</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Finance</div>
          </div>
        </div>
        <Link
          to="/login"
          data-testid="cta-signin-nav"
          className="text-sm font-medium px-4 py-2 rounded-full border border-border hover:bg-foreground/5 transition"
        >
          Sign in
        </Link>
      </nav>

      <section className="px-6 md:px-12 pt-16 md:pt-28 pb-24 max-w-6xl mx-auto">
        <span className="inline-block text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-5">
          Personal finance, designed in Amsterdam
        </span>
        <h1 className="font-display text-5xl md:text-7xl font-bold tracking-tighter leading-[0.95] max-w-4xl">
          Your money,<br /> finally on <em className="not-italic bg-gradient-to-r from-[#0A84FF] to-[#BF5AF2] bg-clip-text text-transparent">one canvas.</em>
        </h1>
        <p className="text-lg md:text-xl text-muted-foreground mt-8 max-w-2xl leading-relaxed">
          Atlas brings every euro you own, spend, save and invest into a single dashboard.
          Built for students in the Netherlands — fast, private, and beautifully simple.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            to="/login"
            data-testid="cta-get-started"
            className="group inline-flex items-center gap-2 bg-foreground text-background px-6 py-3.5 rounded-full font-semibold hover:scale-[1.02] active:scale-[0.98] transition"
          >
            Get started — free
            <ArrowRight size={18} className="group-hover:translate-x-1 transition" />
          </Link>
          <a
            href="#features"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full font-medium border border-border hover:bg-foreground/5 transition"
          >
            See how it works
          </a>
        </div>
      </section>

      <section id="features" className="px-6 md:px-12 pb-24 max-w-6xl mx-auto grid md:grid-cols-2 lg:grid-cols-4 gap-5">
        {[
          { i: Wallet, t: "One dashboard", d: "Net worth, cash, investments, debts. All accounts, one view." },
          { i: LineChart, t: "Smart insights", d: "Track budgets, runway and savings rate in EUR with Dutch formatting." },
          { i: Sparkles, t: "AI assistant", d: "Ask Atlas about your spending, in plain English." },
          { i: ShieldCheck, t: "Private by design", d: "Encrypted credentials, secure cookies, your data stays yours." },
        ].map(({ i: Icon, t, d }) => (
          <div key={t} className="glass rounded-3xl p-6">
            <Icon size={22} strokeWidth={1.5} />
            <div className="mt-4 font-display font-semibold text-lg">{t}</div>
            <div className="text-sm text-muted-foreground mt-1.5 leading-relaxed">{d}</div>
          </div>
        ))}
      </section>
    </div>
  );
}

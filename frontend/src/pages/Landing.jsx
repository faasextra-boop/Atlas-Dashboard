import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

const BG = "https://images.pexels.com/photos/12081339/pexels-photo-12081339.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=1080&w=1920";

export default function Landing() {
  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col">
      <div className="absolute inset-0 -z-10">
        <img src={BG} alt="" className="w-full h-full object-cover opacity-30 dark:opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/80 to-background" />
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
          className="text-sm font-medium px-4 py-2 rounded-full hover:bg-foreground/5 transition"
        >
          Sign in
        </Link>
      </nav>

      <section className="flex-1 flex items-center px-6 md:px-12 py-16 md:py-24">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-block text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-6">
            Atlas Finance
          </span>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.05]">
            Hello.<br />
            <span className="text-muted-foreground">Let&apos;s take a look at your money,</span>
            <br />together.
          </h1>
          <p className="text-base md:text-lg text-muted-foreground mt-8 max-w-xl mx-auto leading-relaxed">
            A calm, private space for your accounts, spending, investments and goals.
            No noise, no ads — just the picture, in plain euros.
          </p>
          <div className="mt-10 flex justify-center">
            <Link
              to="/login"
              data-testid="cta-get-started"
              className="group inline-flex items-center gap-2 bg-foreground text-background px-6 py-3.5 rounded-full font-semibold hover:scale-[1.02] active:scale-[0.98] transition"
            >
              Sign in to continue
              <ArrowRight size={18} className="group-hover:translate-x-1 transition" />
            </Link>
          </div>
          <p className="text-xs text-muted-foreground mt-6">
            New here? You can create a free account on the next screen.
          </p>
        </div>
      </section>

      <footer className="px-6 md:px-12 py-6 text-center text-xs text-muted-foreground">
        Designed in Amsterdam · Your data stays yours.
      </footer>
    </div>
  );
}

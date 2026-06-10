import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, currentMonth, apiErr } from "@/lib/format";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

const MONTH_NAMES_NL = ["januari","februari","maart","april","mei","juni","juli","augustus","september","oktober","november","december"];

function shiftMonth(m, delta) {
  const [y, mm] = m.split("-").map(Number);
  const d = new Date(y, mm - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function monthLabel(m) {
  const [y, mm] = m.split("-").map(Number);
  return `${MONTH_NAMES_NL[mm - 1].replace(/^./, (c) => c.toUpperCase())} ${y}`;
}

export default function Budgets() {
  const [month, setMonth] = useState(currentMonth());
  const [budgets, setBudgets] = useState([]);
  const [cats, setCats] = useState([]);
  const [spending, setSpending] = useState([]);
  const [editing, setEditing] = useState({});

  const load = async () => {
    const [b, c, s] = await Promise.all([
      api.get(`/budgets?month=${month}`),
      api.get("/categories"),
      api.get(`/dashboard/spending-by-category?month=${month}`),
    ]);
    setBudgets(b.data);
    setCats(c.data.filter((x) => x.kind === "expense"));
    setSpending(s.data);
    setEditing({});
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [month]);

  const save = async (cat) => {
    const amount = parseFloat(editing[cat]);
    if (Number.isNaN(amount)) return;
    try {
      await api.post("/budgets", { month, category: cat, amount });
      toast.success(`${cat} budget set`);
      setEditing((e) => { const n = { ...e }; delete n[cat]; return n; });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const getSpent = (cat) => spending.find((s) => s.category === cat)?.spent || 0;
  const getBudget = (cat) => budgets.find((b) => b.category === cat)?.amount || 0;

  // Totals
  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);
  const totalSpent = spending.reduce((s, c) => s + c.spent, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Budgets</h1>
          <p className="text-sm text-muted-foreground">Monthly spending limits per category.</p>
        </div>
        <div className="flex items-center gap-1 glass rounded-full p-1">
          <button
            data-testid="budget-prev-month"
            onClick={() => setMonth(shiftMonth(month, -1))}
            className="w-9 h-9 rounded-full hover:bg-foreground/5 flex items-center justify-center"
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <div data-testid="budget-month-label" className="px-3 min-w-[140px] text-center font-medium text-sm tabular">{monthLabel(month)}</div>
          <button
            data-testid="budget-next-month"
            onClick={() => setMonth(shiftMonth(month, 1))}
            className="w-9 h-9 rounded-full hover:bg-foreground/5 flex items-center justify-center"
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>
          {month !== currentMonth() && (
            <button onClick={() => setMonth(currentMonth())}
              className="ml-1 px-3 py-1 rounded-full text-xs bg-foreground/10 hover:bg-foreground/20">
              Today
            </button>
          )}
        </div>
      </div>

      {/* Summary bar */}
      <div className="glass rounded-2xl px-5 py-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-2xl font-bold tabular">{formatEUR(totalSpent)}</span>
          <span className="text-sm text-muted-foreground">spent of {formatEUR(totalBudget)} budgeted</span>
        </div>
        <div className="flex-1 min-w-[120px] max-w-md h-2 bg-foreground/8 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${Math.min(totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0, 100)}%`,
              background: totalSpent > totalBudget && totalBudget > 0 ? "#FF453A" :
                          totalBudget > 0 && totalSpent / totalBudget >= 0.8 ? "#FF9F0A" : "#30D158",
            }}
          />
        </div>
      </div>

      {/* Compact list — one row per category */}
      <div className="glass rounded-3xl overflow-hidden">
        <ul className="divide-y divide-border/60">
          {cats.map((c) => {
            const budget = getBudget(c.name);
            const spent = getSpent(c.name);
            const pct = budget > 0 ? Math.min(spent / budget, 1.4) : 0;
            const color = pct >= 1 ? "#FF453A" : pct >= 0.8 ? "#FF9F0A" : "#30D158";
            const isEditing = c.name in editing;
            return (
              <li key={c.id} className="px-4 py-2.5 hover:bg-foreground/5 grid grid-cols-12 items-center gap-3">
                <div className="col-span-3 flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                  <span className="text-sm font-medium truncate">{c.name}</span>
                </div>
                <div className="col-span-5 flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-foreground/8 rounded-full overflow-hidden">
                    {budget > 0 && (
                      <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 1) * 100}%`, background: color }} />
                    )}
                  </div>
                  {budget > 0 && (
                    <span className="text-xs text-muted-foreground tabular w-10 text-right">{(pct * 100).toFixed(0)}%</span>
                  )}
                </div>
                <div className="col-span-2 text-sm tabular text-right">
                  <span className={pct >= 1 ? "text-[#FF453A] font-semibold" : "font-semibold"}>{formatEUR(spent)}</span>
                  {budget > 0 && <span className="text-xs text-muted-foreground"> / {formatEUR(budget)}</span>}
                </div>
                <div className="col-span-2 flex justify-end">
                  <input
                    type="number" step="0.01" placeholder="set €"
                    value={isEditing ? editing[c.name] : (budget || "")}
                    onChange={(e) => setEditing({ ...editing, [c.name]: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") save(c.name); }}
                    data-testid={`budget-input-${c.name}`}
                    className="px-3 py-1.5 rounded-full bg-secondary/40 border border-border text-sm w-24 tabular text-right"
                  />
                  {isEditing && (
                    <button onClick={() => save(c.name)} data-testid={`save-budget-${c.name}`}
                      className="ml-1.5 px-2 py-1.5 rounded-full bg-foreground text-background text-xs">
                      <Check size={13} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">Tip: type a number and press Enter (or the ✓) to save.</p>
    </div>
  );
}

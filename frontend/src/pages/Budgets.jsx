import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, currentMonth, apiErr } from "@/lib/format";
import { toast } from "sonner";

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
  };
  useEffect(() => { load(); }, [month]);

  const save = async (cat) => {
    const amount = parseFloat(editing[cat]);
    if (Number.isNaN(amount)) return;
    try {
      await api.post("/budgets", { month, category: cat, amount });
      toast.success(`Budget set for ${cat}`);
      setEditing((e) => { const n = { ...e }; delete n[cat]; return n; });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const getSpent = (cat) => {
    const m = spending.find((s) => s.category === cat);
    return m?.spent || 0;
  };
  const getBudget = (cat) => budgets.find((b) => b.category === cat)?.amount || 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Budgets</h1>
          <p className="text-sm text-muted-foreground">Set monthly spending limits per category.</p>
        </div>
        <input
          type="month" value={month} onChange={(e) => setMonth(e.target.value)}
          data-testid="budget-month-input"
          className="px-4 py-2.5 rounded-full bg-secondary/40 border border-border text-sm"
        />
      </div>

      <div className="space-y-2">
        {cats.map((c) => {
          const budget = getBudget(c.name);
          const spent = getSpent(c.name);
          const pct = budget > 0 ? Math.min(spent / budget, 1.4) : 0;
          const color = pct >= 1 ? "#FF453A" : pct >= 0.8 ? "#FF9F0A" : "#30D158";
          return (
            <div key={c.id} className="glass rounded-2xl p-4 md:p-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
                  <div className="font-medium">{c.name}</div>
                </div>
                <div className="text-sm tabular text-muted-foreground">
                  <span className={pct >= 1 ? "text-[#FF453A] font-semibold" : "font-semibold text-foreground"}>{formatEUR(spent)}</span>
                  {budget > 0 && <> of {formatEUR(budget)}</>}
                </div>
              </div>
              {budget > 0 && (
                <div className="mt-3 h-2 bg-foreground/8 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 1) * 100}%`, background: color }} />
                </div>
              )}
              <div className="mt-3 flex gap-2 items-center">
                <input
                  type="number" step="0.01" placeholder="Set budget €"
                  value={editing[c.name] ?? (budget || "")}
                  onChange={(e) => setEditing({ ...editing, [c.name]: e.target.value })}
                  data-testid={`budget-input-${c.name}`}
                  className="px-3 py-1.5 rounded-full bg-secondary/40 border border-border text-sm w-36"
                />
                <button
                  onClick={() => save(c.name)}
                  data-testid={`save-budget-${c.name}`}
                  className="px-4 py-1.5 rounded-full bg-foreground text-background text-sm font-medium"
                >
                  Save
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

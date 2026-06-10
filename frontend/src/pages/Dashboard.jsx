import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, formatEURShort, formatPct } from "@/lib/format";
import {
  TrendingUp, TrendingDown, Sparkles, Calendar, Settings2, X, Plus, Check,
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { Link } from "react-router-dom";
import { toast } from "sonner";

const COLORS = ["#0A84FF", "#30D158", "#BF5AF2", "#FF9F0A", "#FF453A"];

const ALL_WIDGETS = [
  { k: "net_worth", l: "Net Worth & history" },
  { k: "allocation", l: "Assets allocation" },
  { k: "monthly_spending", l: "Monthly spending" },
  { k: "runway", l: "Cash runway" },
  { k: "upcoming_bills", l: "Upcoming bills" },
  { k: "spending_by_category", l: "Spending by category" },
];

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [bycat, setBycat] = useState([]);
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [s, h, c, p] = await Promise.all([
        api.get("/dashboard/summary"),
        api.get("/dashboard/net-worth-history?months=6"),
        api.get("/dashboard/spending-by-category"),
        api.get("/preferences"),
      ]);
      setSummary(s.data);
      setHistory(h.data);
      setBycat(c.data);
      setPrefs(p.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const seedDemo = async () => {
    try {
      await api.post("/seed/demo");
      toast.success("Demo data loaded");
      load();
    } catch (e) { toast.error("Could not seed"); }
  };

  if (loading || !summary) {
    return <div className="text-muted-foreground">Loading your finances…</div>;
  }

  const noData = summary.net_worth === 0 && summary.monthly_spent === 0;

  const allocation = [
    { name: "Cash", value: summary.cash },
    { name: "Savings", value: summary.savings },
    { name: "Investments", value: summary.investments },
  ].filter((x) => x.value > 0);

  const budgetUsed = summary.monthly_budget > 0
    ? Math.min(summary.monthly_spent / summary.monthly_budget, 1)
    : 0;
  const budgetRemaining = Math.max(summary.monthly_budget - summary.monthly_spent, 0);

  const runwayPct = Math.min(summary.runway_months / 12, 1);

  const widgets = prefs?.dashboard_widgets || ["net_worth", "allocation", "monthly_spending", "runway", "upcoming_bills", "spending_by_category"];
  const show = (k) => widgets.includes(k);

  const toggleWidget = async (k) => {
    const has = widgets.includes(k);
    const next = has ? widgets.filter((x) => x !== k) : [...widgets, k];
    setPrefs((p) => ({ ...(p || {}), dashboard_widgets: next }));
    try { await api.put("/preferences", { dashboard_widgets: next }); }
    catch { toast.error("Could not save"); }
  };

  const hiddenWidgets = ALL_WIDGETS.filter((w) => !widgets.includes(w.k));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Your money at a glance.</p>
        </div>
        <button
          onClick={() => setEditMode((v) => !v)}
          data-testid="customize-dashboard-btn"
          className={`px-4 py-2.5 rounded-full text-sm font-medium flex items-center gap-2 transition ${
            editMode ? "bg-foreground text-background" : "border border-border hover:bg-foreground/5"
          }`}
        >
          {editMode ? <><Check size={15} /> Done</> : <><Settings2 size={15} /> Customize</>}
        </button>
      </div>

      {editMode && hiddenWidgets.length > 0 && (
        <div className="glass rounded-3xl p-5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Hidden widgets — tap to restore</div>
          <div className="flex gap-2 flex-wrap">
            {hiddenWidgets.map((w) => (
              <button
                key={w.k} onClick={() => toggleWidget(w.k)}
                data-testid={`restore-widget-${w.k}`}
                className="px-3 py-2 rounded-full border border-dashed border-border text-sm flex items-center gap-2 hover:bg-foreground/5"
              >
                <Plus size={13} /> {w.l}
              </button>
            ))}
          </div>
        </div>
      )}

      {noData && (
        <div className="glass rounded-3xl p-6 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="font-display font-semibold text-lg">Want to see Atlas in action?</div>
            <div className="text-sm text-muted-foreground">Load sample Dutch student data — accounts, transactions, budgets and a Lisbon trip.</div>
          </div>
          <button
            data-testid="seed-demo-btn"
            onClick={seedDemo}
            className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium hover:scale-[1.02] active:scale-[0.98] transition"
          >
            <Sparkles size={16} className="inline mr-2" /> Load demo data
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Net Worth Hero */}
        {show("net_worth") && (
        <div className="glass rounded-3xl p-7 lg:col-span-2">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Net Worth</div>
          <div className="mt-2 flex items-baseline gap-3 flex-wrap">
            <div data-testid="net-worth-value" className="font-display text-4xl md:text-5xl font-bold tabular tracking-tighter">
              {formatEUR(summary.net_worth)}
            </div>
            <div className={`text-sm font-medium flex items-center gap-1 ${summary.savings_rate >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
              {summary.savings_rate >= 0 ? <TrendingUp size={14}/> : <TrendingDown size={14}/>}
              {formatPct(summary.savings_rate)} savings rate
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 mt-6 text-sm">
            <div>
              <div className="text-muted-foreground text-xs">Assets</div>
              <div className="font-semibold tabular">{formatEUR(summary.assets)}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">Liabilities</div>
              <div className="font-semibold tabular">{formatEUR(summary.liabilities)}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">Liquid</div>
              <div className="font-semibold tabular">{formatEUR(summary.cash + summary.savings)}</div>
            </div>
          </div>
          {history.length > 0 && (
            <div className="h-44 mt-5">
              <ResponsiveContainer>
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0A84FF" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="#0A84FF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
                    formatter={(v) => formatEUR(v)}
                  />
                  <Area dataKey="net_worth" stroke="#0A84FF" strokeWidth={2.5} fill="url(#nw)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        )}

        {/* Allocation */}
        {show("allocation") && (
        <div className="glass rounded-3xl p-7 relative">
          {editMode && <WidgetX k="allocation" toggle={toggleWidget} />}
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Assets Breakdown</div>
          {allocation.length === 0 ? (
            <div className="text-sm text-muted-foreground mt-4">Add accounts to see allocation.</div>
          ) : (
            <div className="h-56 mt-2">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={4}>
                    {allocation.map((a, i) => <Cell key={a.name} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatEUR(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Monthly Spending */}
        {show("monthly_spending") && (
        <div className="glass rounded-3xl p-6 relative">
          {editMode && <WidgetX k="monthly_spending" toggle={toggleWidget} />}
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">This Month</div>
          <div data-testid="monthly-spent-value" className="font-display text-3xl font-bold tabular mt-2">
            {formatEUR(summary.monthly_spent)}
          </div>
          <div className="text-xs text-muted-foreground">spent of {formatEUR(summary.monthly_budget || 0)} budget</div>
          <div className="mt-4 h-2 bg-foreground/8 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${budgetUsed * 100}%`,
                background: budgetUsed >= 1 ? "#FF453A" : budgetUsed >= 0.8 ? "#FF9F0A" : "#30D158",
              }}
            />
          </div>
          <div className="text-xs mt-2 text-muted-foreground">
            {summary.monthly_budget > 0
              ? <>Remaining: <span className="font-medium text-foreground">{formatEUR(budgetRemaining)}</span></>
              : <>Set a <Link to="/budgets" className="underline">budget</Link> to track progress</>}
          </div>
        </div>
        )}

        {/* Cash Runway */}
        {show("runway") && (
        <div className="glass rounded-3xl p-6 relative">
          {editMode && <WidgetX k="runway" toggle={toggleWidget} />}
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Cash Runway</div>
          <div data-testid="runway-value" className="font-display text-3xl font-bold tabular mt-2">
            {summary.runway_months.toFixed(1)} <span className="text-base text-muted-foreground font-medium">months</span>
          </div>
          <div className="text-xs text-muted-foreground">
            With liquid {formatEURShort(summary.cash + summary.savings)}
          </div>
          <div className="mt-4 h-2 bg-foreground/8 rounded-full overflow-hidden">
            <div className="h-full bg-[#0A84FF] rounded-full transition-all" style={{ width: `${runwayPct * 100}%` }} />
          </div>
          <div className="text-xs mt-2 text-muted-foreground">12-month target</div>
        </div>
        )}

        {/* Upcoming Bills */}
        {show("upcoming_bills") && (
        <div className="glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Upcoming Bills</div>
            <Calendar size={14} className="text-muted-foreground" />
          </div>
          {summary.upcoming_bills?.length ? (
            <ul className="mt-3 space-y-2.5">
              {summary.upcoming_bills.map((b) => (
                <li key={b.id} className="flex items-center justify-between text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{b.name}</div>
                    <div className="text-xs text-muted-foreground">
                      in {b.days_until} {b.days_until === 1 ? "day" : "days"}
                    </div>
                  </div>
                  <div className="tabular font-semibold">{formatEUR(b.amount)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-sm text-muted-foreground mt-3">No upcoming bills.</div>
          )}
        </div>
        )}
      </div>

      {/* Spend by category */}
      {show("spending_by_category") && bycat.length > 0 && (
        <div className="glass rounded-3xl p-6 relative">
          {editMode && <WidgetX k="spending_by_category" toggle={toggleWidget} />}
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Spending by category</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-4">
            {bycat.slice(0, 8).map((c, i) => (
              <div key={c.category} className="flex items-center gap-3">
                <span className="w-2 h-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                <span className="flex-1 text-sm">{c.category}</span>
                <span className="text-sm font-semibold tabular">{formatEUR(c.spent)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WidgetX({ k, toggle }) {
  return (
    <button
      onClick={() => toggle(k)}
      data-testid={`hide-widget-${k}`}
      className="absolute -top-2 -right-2 z-10 w-7 h-7 rounded-full bg-[#FF453A] text-white flex items-center justify-center shadow-lg hover:scale-110 transition"
      title="Hide widget"
    >
      <X size={14} />
    </button>
  );
}

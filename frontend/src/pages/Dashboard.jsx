import { useEffect, useState, useMemo } from "react";
import { Responsive, WidthProvider } from "react-grid-layout/legacy";
import { api } from "@/lib/api";
import { usePrefs } from "@/contexts/PrefsContext";
import { formatPct, formatDateNL } from "@/lib/format";
import {
  TrendingUp, TrendingDown, Sparkles, Calendar, Settings2, X, Plus, Check,
  ArrowUpRight, ArrowDownRight, PiggyBank, Target as TargetIcon, MessageCircle,
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip,
  PieChart, Pie, Cell, Legend, BarChart, Bar,
} from "recharts";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const RGL = WidthProvider(Responsive);
const COLORS = ["#0A84FF", "#30D158", "#BF5AF2", "#FF9F0A", "#FF453A", "#64D2FF"];
const RGL_BREAKPOINTS = { lg: 1200, md: 768, sm: 0 };
const RGL_COLS = { lg: 12, md: 8, sm: 4 };
const RGL_MARGIN = [16, 16];

// All available widgets
const WIDGETS = [
  { k: "net_worth", l: "Net Worth", defaultSize: { w: 8, h: 8 } },
  { k: "allocation", l: "Allocation", defaultSize: { w: 4, h: 8 } },
  { k: "monthly_spending", l: "Monthly Spending", defaultSize: { w: 4, h: 5 } },
  { k: "runway", l: "Cash Runway", defaultSize: { w: 4, h: 5 } },
  { k: "upcoming_bills", l: "Upcoming Bills", defaultSize: { w: 4, h: 5 } },
  { k: "spending_by_category", l: "Spending by Category", defaultSize: { w: 6, h: 6 } },
  { k: "recent_transactions", l: "Recent Transactions", defaultSize: { w: 6, h: 7 } },
  { k: "savings_goals", l: "Goal Progress", defaultSize: { w: 4, h: 6 } },
  { k: "ai_insight", l: "Today's Insight (AI)", defaultSize: { w: 6, h: 4 } },
  { k: "monthly_compare", l: "Income vs Expenses", defaultSize: { w: 4, h: 6 } },
];

// Default layout (lg breakpoint, 12 cols)
const DEFAULT_LAYOUT_LG = [
  { i: "net_worth", x: 0, y: 0, w: 8, h: 8 },
  { i: "allocation", x: 8, y: 0, w: 4, h: 8 },
  { i: "monthly_spending", x: 0, y: 8, w: 4, h: 5 },
  { i: "runway", x: 4, y: 8, w: 4, h: 5 },
  { i: "upcoming_bills", x: 8, y: 8, w: 4, h: 5 },
  { i: "spending_by_category", x: 0, y: 13, w: 6, h: 6 },
  { i: "recent_transactions", x: 6, y: 13, w: 6, h: 7 },
  { i: "savings_goals", x: 0, y: 19, w: 4, h: 6 },
  { i: "ai_insight", x: 4, y: 19, w: 6, h: 4 },
  { i: "monthly_compare", x: 8, y: 19, w: 4, h: 6 },
];

export default function Dashboard() {
  const { prefs, update, fmt, fmtShort, loaded } = usePrefs();
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [bycat, setBycat] = useState([]);
  const [recent, setRecent] = useState([]);
  const [goals, setGoals] = useState([]);
  const [insight, setInsight] = useState(null);
  const [insightBusy, setInsightBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [s, h, c, r, g] = await Promise.all([
        api.get("/dashboard/summary"),
        api.get("/dashboard/net-worth-history?months=6"),
        api.get("/dashboard/spending-by-category"),
        api.get("/transactions?limit=8"),
        api.get("/goals"),
      ]);
      setSummary(s.data);
      setHistory(h.data);
      setBycat(c.data);
      setRecent(r.data);
      setGoals(g.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const widgets = prefs?.dashboard_widgets || WIDGETS.map((w) => w.k);
  const layout = useMemo(() => {
    const saved = (prefs?.dashboard_layout || []).filter((l) => widgets.includes(l.i));
    const missing = widgets.filter((w) => !saved.find((s) => s.i === w));
    const fromDefault = DEFAULT_LAYOUT_LG.filter((d) => missing.includes(d.i));
    return [...saved, ...fromDefault];
  }, [prefs?.dashboard_layout, widgets]);

  const onLayoutChange = (newLayout) => {
    const compact = newLayout.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }));
    update({ dashboard_layout: compact });
  };

  const toggleWidget = (k) => {
    const has = widgets.includes(k);
    const next = has ? widgets.filter((x) => x !== k) : [...widgets, k];
    update({ dashboard_widgets: next });
  };

  const hiddenWidgets = WIDGETS.filter((w) => !widgets.includes(w.k));

  const askInsight = async () => {
    setInsightBusy(true);
    try {
      const { data } = await api.post("/ai/chat", {
        message: "In ONE short sentence (max 30 words), summarize my finances right now and end with one actionable tip. No greetings.",
      });
      setInsight(data.reply);
    } catch (e) {
      setInsight("Could not generate insight. Check Money page to add some data first.");
    } finally { setInsightBusy(false); }
  };

  const seedDemo = async () => {
    try {
      await api.post("/seed/demo");
      toast.success("Demo data loaded");
      load();
    } catch { toast.error("Could not seed"); }
  };

  if (loading || !summary || !loaded) {
    return <div className="text-muted-foreground">Loading your finances…</div>;
  }

  const noData = summary.net_worth === 0 && summary.monthly_spent === 0;
  const allocation = [
    { name: "Cash", value: summary.cash },
    { name: "Savings", value: summary.savings },
    { name: "Investments", value: summary.investments },
  ].filter((x) => x.value > 0);

  const widgetData = { summary, history, bycat, recent, goals, allocation, insight, insightBusy, askInsight, fmt, fmtShort };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {editMode ? "Drag to move · drag corner to resize · X to remove" : "Your money at a glance."}
          </p>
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

      {editMode && (
        <div className="glass rounded-3xl p-5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
            Add a widget — {hiddenWidgets.length} available
          </div>
          {hiddenWidgets.length === 0 ? (
            <div className="text-sm text-muted-foreground">All widgets are visible.</div>
          ) : (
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
          )}
        </div>
      )}

      {noData && (
        <div className="glass rounded-3xl p-6 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="font-display font-semibold text-lg">Welcome to Atlas</div>
            <div className="text-sm text-muted-foreground">Add an account or load sample data to see your dashboard come alive.</div>
          </div>
          <button data-testid="seed-demo-btn" onClick={seedDemo}
            className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">
            <Sparkles size={16} className="inline mr-2" /> Load demo data
          </button>
        </div>
      )}

      <RGL
        className={editMode ? "ring-1 ring-dashed ring-border rounded-3xl" : ""}
        layouts={{ lg: layout, md: layout, sm: layout }}
        breakpoints={RGL_BREAKPOINTS}
        cols={RGL_COLS}
        rowHeight={48}
        onLayoutChange={onLayoutChange}
        isDraggable={editMode}
        isResizable={editMode}
        compactType="vertical"
        margin={RGL_MARGIN}
        draggableHandle=".widget-drag"
      >
        {widgets.map((k) => (
          <div key={k} className="relative">
            <Widget
              k={k} editMode={editMode}
              onRemove={() => toggleWidget(k)}
              data={widgetData}
            />
          </div>
        ))}
      </RGL>
    </div>
  );
}

function Widget({ k, editMode, onRemove, data }) {
  const { summary, history, bycat, recent, goals, allocation, insight, insightBusy, askInsight, fmt, fmtShort } = data;
  return (
    <div className={`glass rounded-3xl p-5 h-full overflow-hidden flex flex-col ${editMode ? "widget-drag cursor-move ring-1 ring-foreground/10" : ""}`}>
      {editMode && (
        <button onClick={onRemove} data-testid={`hide-widget-${k}`}
          className="absolute -top-2 -right-2 z-10 w-7 h-7 rounded-full bg-[#FF453A] text-white flex items-center justify-center shadow-lg hover:scale-110 transition">
          <X size={14} />
        </button>
      )}
      <WidgetBody k={k} summary={summary} history={history} bycat={bycat} recent={recent}
        goals={goals} allocation={allocation} insight={insight} insightBusy={insightBusy}
        askInsight={askInsight} fmt={fmt} fmtShort={fmtShort} />
    </div>
  );
}

function WidgetBody({ k, summary, history, bycat, recent, goals, allocation, insight, insightBusy, askInsight, fmt, fmtShort }) {
  if (k === "net_worth") {
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Net Worth</div>
        <div className="mt-1 flex items-baseline gap-3 flex-wrap">
          <div data-testid="net-worth-value" className="font-display text-4xl font-bold tabular tracking-tight">{fmt(summary.net_worth)}</div>
          <div className={`text-sm font-medium flex items-center gap-1 ${summary.savings_rate >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
            {summary.savings_rate >= 0 ? <TrendingUp size={14}/> : <TrendingDown size={14}/>}
            {formatPct(summary.savings_rate)} saved
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 mt-3 text-sm">
          <Stat label="Assets" value={fmtShort(summary.assets)} />
          <Stat label="Liabilities" value={fmtShort(summary.liabilities)} />
          <Stat label="Liquid" value={fmtShort(summary.cash + summary.savings)} />
        </div>
        {history.length > 0 && (
          <div className="flex-1 mt-3 min-h-[80px]">
            <ResponsiveContainer>
              <AreaChart data={history}>
                <defs>
                  <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0A84FF" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#0A84FF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip contentStyle={tooltipStyle} formatter={fmt} />
                <Area dataKey="net_worth" stroke="#0A84FF" strokeWidth={2.5} fill="url(#nw)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </>
    );
  }

  if (k === "allocation") {
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Allocation</div>
        {allocation.length === 0 ? <Empty>No assets yet</Empty> : (
          <div className="flex-1 mt-2 min-h-[100px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={allocation} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="80%" paddingAngle={4}>
                  {allocation.map((a, i) => <Cell key={a.name} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={fmt} contentStyle={tooltipStyle} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </>
    );
  }

  if (k === "monthly_spending") {
    const budgetUsed = summary.monthly_budget > 0 ? Math.min(summary.monthly_spent / summary.monthly_budget, 1) : 0;
    const remaining = Math.max(summary.monthly_budget - summary.monthly_spent, 0);
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">This Month</div>
        <div className="font-display text-3xl font-bold tabular mt-1">{fmt(summary.monthly_spent)}</div>
        <div className="text-xs text-muted-foreground">spent of {fmt(summary.monthly_budget || 0)}</div>
        <div className="mt-3 h-2 bg-foreground/8 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{
            width: `${budgetUsed * 100}%`,
            background: budgetUsed >= 1 ? "#FF453A" : budgetUsed >= 0.8 ? "#FF9F0A" : "#30D158",
          }} />
        </div>
        <div className="text-xs mt-2 text-muted-foreground">
          {summary.monthly_budget > 0
            ? <>Remaining: <span className="font-medium text-foreground">{fmt(remaining)}</span></>
            : <>Set a <Link to="/planning" className="underline">budget</Link></>}
        </div>
      </>
    );
  }

  if (k === "runway") {
    const pct = Math.min(summary.runway_months / 12, 1);
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Cash Runway</div>
        <div data-testid="runway-value" className="font-display text-3xl font-bold tabular mt-1">
          {summary.runway_months.toFixed(1)} <span className="text-base text-muted-foreground font-medium">months</span>
        </div>
        <div className="text-xs text-muted-foreground">Liquid {fmtShort(summary.cash + summary.savings)}</div>
        <div className="mt-3 h-2 bg-foreground/8 rounded-full overflow-hidden">
          <div className="h-full bg-[#0A84FF] rounded-full transition-all" style={{ width: `${pct * 100}%` }} />
        </div>
        <div className="text-xs mt-2 text-muted-foreground">12-month target</div>
      </>
    );
  }

  if (k === "upcoming_bills") {
    return (
      <>
        <div className="flex items-center justify-between">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Upcoming Bills</div>
          <Calendar size={13} className="text-muted-foreground" />
        </div>
        {summary.upcoming_bills?.length ? (
          <ul className="mt-3 space-y-2 flex-1 overflow-auto scrollbar-hidden">
            {summary.upcoming_bills.map((b) => (
              <li key={b.id} className="flex items-center justify-between text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{b.name}</div>
                  <div className="text-xs text-muted-foreground">in {b.days_until}d</div>
                </div>
                <div className="tabular font-semibold">{fmt(b.amount)}</div>
              </li>
            ))}
          </ul>
        ) : <Empty>No upcoming bills</Empty>}
      </>
    );
  }

  if (k === "spending_by_category") {
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Spending by category</div>
        {bycat.length === 0 ? <Empty>No spending yet</Empty> : (
          <div className="flex-1 mt-3 space-y-1.5 overflow-auto scrollbar-hidden">
            {bycat.slice(0, 8).map((c, i) => (
              <div key={c.category} className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                <span className="flex-1 text-sm truncate">{c.category}</span>
                <span className="text-sm font-semibold tabular">{fmt(c.spent)}</span>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  if (k === "recent_transactions") {
    return (
      <>
        <div className="flex items-center justify-between">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Recent transactions</div>
          <Link to="/money" className="text-xs text-muted-foreground hover:text-foreground">See all</Link>
        </div>
        {recent.length === 0 ? <Empty>No transactions</Empty> : (
          <ul className="flex-1 mt-3 space-y-2 overflow-auto scrollbar-hidden">
            {recent.slice(0, 7).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0 flex items-center gap-2">
                  {t.amount < 0
                    ? <ArrowDownRight size={14} className="text-[#FF453A] shrink-0" />
                    : <ArrowUpRight size={14} className="text-[#30D158] shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-medium truncate text-sm">{t.description}</div>
                    <div className="text-xs text-muted-foreground">{formatDateNL(t.date)} · {t.category}</div>
                  </div>
                </div>
                <div className={`tabular font-semibold ${t.amount < 0 ? "" : "text-[#30D158]"}`}>
                  {t.amount < 0 ? "" : "+"}{fmt(t.amount)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  if (k === "savings_goals") {
    return (
      <>
        <div className="flex items-center justify-between">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Goal progress</div>
          <PiggyBank size={13} className="text-muted-foreground" />
        </div>
        {goals.length === 0 ? <Empty>No goals — <Link to="/planning" className="underline">create one</Link></Empty> : (
          <ul className="flex-1 mt-3 space-y-3 overflow-auto scrollbar-hidden">
            {goals.slice(0, 4).map((g) => {
              const p = g.target_amount > 0 ? Math.min(g.current_amount / g.target_amount, 1) : 0;
              return (
                <li key={g.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium truncate">{g.name}</span>
                    <span className="text-xs text-muted-foreground tabular">{(p * 100).toFixed(0)}%</span>
                  </div>
                  <div className="h-1.5 bg-foreground/8 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-[#0A84FF] to-[#30D158] rounded-full" style={{ width: `${p * 100}%` }} />
                  </div>
                  <div className="text-xs text-muted-foreground mt-1 tabular">{fmt(g.current_amount)} / {fmt(g.target_amount)}</div>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  if (k === "ai_insight") {
    return (
      <>
        <div className="flex items-center justify-between">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground flex items-center gap-1">
            <Sparkles size={11} /> Today&apos;s insight
          </div>
          <button onClick={askInsight} disabled={insightBusy}
            data-testid="ai-insight-btn"
            className="text-xs px-2.5 py-1 rounded-full border border-border hover:bg-foreground/5 disabled:opacity-50">
            {insightBusy ? "Thinking…" : insight ? "Refresh" : "Ask Atlas"}
          </button>
        </div>
        <div className="flex-1 mt-3 flex items-center">
          {insight ? (
            <div className="text-sm leading-relaxed">{insight}</div>
          ) : (
            <div className="text-sm text-muted-foreground">
              Tap <span className="font-medium text-foreground">Ask Atlas</span> to get a one-sentence read on your finances right now.
            </div>
          )}
        </div>
      </>
    );
  }

  if (k === "monthly_compare") {
    const data = [
      { name: "In", v: summary.monthly_income, c: "#30D158" },
      { name: "Out", v: summary.monthly_spent, c: "#FF453A" },
    ];
    return (
      <>
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Income vs Expenses</div>
        <div className="grid grid-cols-2 gap-3 mt-2">
          <div>
            <div className="text-xs text-muted-foreground">In</div>
            <div className="font-semibold tabular text-[#30D158]">{fmtShort(summary.monthly_income)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Out</div>
            <div className="font-semibold tabular text-[#FF453A]">{fmtShort(summary.monthly_spent)}</div>
          </div>
        </div>
        <div className="flex-1 mt-2 min-h-[80px]">
          <ResponsiveContainer>
            <BarChart data={data}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis hide />
              <Tooltip formatter={fmt} contentStyle={tooltipStyle} />
              <Bar dataKey="v" radius={[8, 8, 0, 0]}>
                {data.map((d) => <Cell key={d.name} fill={d.c} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </>
    );
  }

  return <Empty>Unknown widget</Empty>;
}

const tooltipStyle = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 };

function Stat({ label, value }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold tabular">{value}</div>
    </div>
  );
}
function Empty({ children }) {
  return <div className="text-sm text-muted-foreground flex-1 flex items-center justify-center text-center">{children}</div>;
}

import { useEffect, useMemo, useState } from "react";
import { api, getAuthToken } from "@/lib/api";
import { usePrefs } from "@/contexts/PrefsContext";
import { Download, FileText, FileSpreadsheet, TrendingUp, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
} from "recharts";

const PRESETS = [
  { k: "this_month", l: "This month" },
  { k: "last_month", l: "Last month" },
  { k: "ytd", l: "Year to date" },
  { k: "last_year", l: "Last year" },
  { k: "all", l: "All time" },
  { k: "custom", l: "Custom" },
];

function rangeFor(k) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (k === "this_month") return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (k === "last_month") return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (k === "ytd") return [`${y}-01-01`, iso(today)];
  if (k === "last_year") return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  if (k === "all") return ["2000-01-01", iso(today)];
  return [iso(new Date(y, m, 1)), iso(today)];
}

export default function Reports() {
  const { fmt } = usePrefs();
  const [preset, setPreset] = useState("this_month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(null);

  useEffect(() => {
    if (preset !== "custom") {
      const [f, t] = rangeFor(preset);
      setFrom(f);
      setTo(t);
    }
  }, [preset]);

  useEffect(() => {
    if (!from || !to) return;
    setLoading(true);
    api.get(`/reports/summary?date_from=${from}&date_to=${to}`)
      .then((r) => setData(r.data))
      .catch((e) => { toast.error(apiErr(e)); setData(null); })
      .finally(() => setLoading(false));
  }, [from, to]);

  const download = async (kind) => {
    if (!from || !to) return;
    setDownloading(kind);
    try {
      const token = getAuthToken();
      // Browser must do the download directly so it can save the file.
      const res = await fetch(
        `${api.defaults.baseURL}/reports/${kind}?date_from=${from}&date_to=${to}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `atlas-report-${from}_to_${to}.${kind === "csv" ? "csv" : "pdf"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${kind.toUpperCase()} downloaded`);
    } catch (e) {
      toast.error(`Could not download (${e.message})`);
    } finally {
      setDownloading(null);
    }
  };

  const monthBars = useMemo(() => (data?.by_month || []).map((m) => ({
    month: m.month.slice(2),
    income: m.income,
    spent: m.spent,
    net: m.income - m.spent,
  })), [data]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Reports</h1>
          <p className="text-sm text-muted-foreground">
            Download monthly or annual reports as PDF or CSV.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            data-testid="export-csv-btn"
            disabled={!data || downloading}
            onClick={() => download("csv")}
            className="px-4 py-2.5 rounded-full border border-border hover:bg-foreground/5 text-sm font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <FileSpreadsheet size={14} /> {downloading === "csv" ? "Exporting…" : "Export CSV"}
          </button>
          <button
            data-testid="export-pdf-btn"
            disabled={!data || downloading}
            onClick={() => download("pdf")}
            className="px-4 py-2.5 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <FileText size={14} /> {downloading === "pdf" ? "Generating…" : "Export PDF"}
          </button>
        </div>
      </div>

      {/* Range pickers */}
      <div className="glass rounded-3xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 p-1 glass rounded-full">
          {PRESETS.map((p) => (
            <button
              key={p.k}
              data-testid={`preset-${p.k}`}
              onClick={() => setPreset(p.k)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${
                preset === p.k ? "bg-foreground text-background" : "hover:bg-foreground/5"
              }`}
            >
              {p.l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <input
            type="date"
            data-testid="report-from"
            value={from}
            onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }}
            className="px-3 py-2 rounded-xl bg-secondary/40 border border-border text-sm"
          />
          <span className="text-muted-foreground text-sm">→</span>
          <input
            type="date"
            data-testid="report-to"
            value={to}
            onChange={(e) => { setTo(e.target.value); setPreset("custom"); }}
            className="px-3 py-2 rounded-xl bg-secondary/40 border border-border text-sm"
          />
        </div>
      </div>

      {loading || !data ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">
          {loading ? "Crunching your numbers…" : "Pick a range to view your report."}
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Kpi label="Income"   value={fmt(data.income)} accent="#30D158" data-testid="kpi-income" />
            <Kpi label="Spent"    value={fmt(data.spent)}  accent="#FF453A" data-testid="kpi-spent" />
            <Kpi label="Net"      value={fmt(data.net)}    accent={data.net >= 0 ? "#30D158" : "#FF453A"} data-testid="kpi-net" />
            <Kpi label="Savings rate" value={`${(data.savings_rate * 100).toFixed(1)}%`} data-testid="kpi-savings-rate" />
          </div>

          {/* Month-by-month bar chart */}
          {monthBars.length > 1 && (
            <div className="glass rounded-3xl p-5">
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
                Month by month
              </div>
              <div className="h-[260px]">
                <ResponsiveContainer>
                  <BarChart data={monthBars} barGap={4}>
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis hide />
                    <Tooltip
                      formatter={(v) => fmt(Number(v))}
                      contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
                    />
                    <Bar dataKey="income" radius={[6, 6, 0, 0]} fill="#30D158" />
                    <Bar dataKey="spent"  radius={[6, 6, 0, 0]} fill="#FF453A" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* By category */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="glass rounded-3xl p-5">
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
                Spending by category
              </div>
              {data.by_category.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">No spending in this range.</div>
              ) : (
                <ul className="space-y-2">
                  {data.by_category.slice(0, 12).map((c) => {
                    const pct = data.spent > 0 ? (c.amount / data.spent) * 100 : 0;
                    return (
                      <li key={c.category} className="text-sm">
                        <div className="flex justify-between mb-1">
                          <span className="truncate">{c.category}</span>
                          <span className="tabular font-semibold">{fmt(c.amount)}</span>
                        </div>
                        <div className="h-1.5 bg-foreground/8 rounded-full overflow-hidden">
                          <div className="h-full bg-foreground/40 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="glass rounded-3xl p-5">
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-3">
                Largest transactions
              </div>
              {data.largest.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">No transactions in this range.</div>
              ) : (
                <ul className="space-y-2.5">
                  {data.largest.slice(0, 10).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 flex items-center gap-2">
                        {t.amount < 0
                          ? <TrendingDown size={14} className="text-[#FF453A] shrink-0" />
                          : <TrendingUp size={14} className="text-[#30D158] shrink-0" />}
                        <div className="min-w-0">
                          <div className="font-medium truncate">{t.description}</div>
                          <div className="text-xs text-muted-foreground">{(t.date || "").slice(0, 10)} · {t.category}</div>
                        </div>
                      </div>
                      <div className={`tabular font-semibold ${t.amount < 0 ? "" : "text-[#30D158]"}`}>
                        {t.amount < 0 ? "" : "+"}{fmt(t.amount)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Download size={11} /> {data.tx_count} transactions in range
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, accent, ...props }) {
  return (
    <div className="glass rounded-3xl p-4" {...props}>
      <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</div>
      <div className="font-display text-2xl font-bold tabular mt-1" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
    </div>
  );
}

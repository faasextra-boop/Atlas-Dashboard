import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, formatPct } from "@/lib/format";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import DateRangePicker, { isoToday, isoDaysAgo } from "@/components/atlas/DateRangePicker";

export default function CashFlow() {
  const [range, setRange] = useState({ from: isoDaysAgo(30), to: isoToday() });
  const [cf, setCf] = useState(null);
  const [byCat, setByCat] = useState([]);

  useEffect(() => {
    const params = {};
    if (range.from) params.date_from = range.from;
    if (range.to) params.date_to = range.to;
    api.get("/dashboard/cash-flow", { params }).then((r) => setCf(r.data));
    api.get("/dashboard/spending-by-category", { params }).then((r) => setByCat(r.data));
  }, [range]);

  if (!cf) return <div className="text-muted-foreground">Loading…</div>;

  const data = [
    { name: "Income", v: cf.income, c: "#30D158" },
    { name: "Spent", v: cf.spent, c: "#FF453A" },
    { name: "Net", v: Math.max(cf.net, 0), c: "#0A84FF" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Cash Flow</h1>
          <p className="text-sm text-muted-foreground">Money in and out over any time range.</p>
        </div>
        <DateRangePicker value={range} onChange={setRange} testid="cf-range" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Income</div>
          <div className="font-display text-3xl font-bold tabular mt-2 text-[#30D158]">{formatEUR(cf.income)}</div>
        </div>
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Expenses</div>
          <div className="font-display text-3xl font-bold tabular mt-2 text-[#FF453A]">{formatEUR(cf.spent)}</div>
        </div>
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Net · Savings rate</div>
          <div className="font-display text-3xl font-bold tabular mt-2">{formatEUR(cf.net)}</div>
          <div className="text-sm text-muted-foreground">{formatPct(cf.savings_rate)} saved</div>
        </div>
      </div>

      <div className="glass rounded-3xl p-6">
        <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">In vs Out</div>
        <div className="h-64 mt-3">
          <ResponsiveContainer>
            <BarChart data={data}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis hide />
              <Tooltip formatter={(v) => formatEUR(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} />
              <Bar dataKey="v" radius={[12, 12, 0, 0]}>
                {data.map((d) => <Cell key={d.name} fill={d.c} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {byCat.length > 0 && (
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Top expense categories</div>
          <div className="space-y-2 mt-4">
            {byCat.slice(0, 10).map((c) => {
              const max = byCat[0].spent;
              const pct = (c.spent / max) * 100;
              return (
                <div key={c.category}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{c.category}</span>
                    <span className="font-semibold tabular">{formatEUR(c.spent)}</span>
                  </div>
                  <div className="h-2 bg-foreground/8 rounded-full overflow-hidden">
                    <div className="h-full bg-foreground/70 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

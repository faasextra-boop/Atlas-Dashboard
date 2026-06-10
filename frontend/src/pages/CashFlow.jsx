import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, currentMonth, formatPct } from "@/lib/format";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";

export default function CashFlow() {
  const [summary, setSummary] = useState(null);
  const [byCat, setByCat] = useState([]);

  useEffect(() => {
    api.get("/dashboard/summary").then((r) => setSummary(r.data));
    api.get(`/dashboard/spending-by-category?month=${currentMonth()}`).then((r) => setByCat(r.data));
  }, []);

  if (!summary) return <div className="text-muted-foreground">Loading…</div>;

  const data = [
    { name: "Income", v: summary.monthly_income, c: "#30D158" },
    { name: "Spent", v: summary.monthly_spent, c: "#FF453A" },
    { name: "Saved", v: Math.max(summary.monthly_income - summary.monthly_spent, 0), c: "#0A84FF" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Cash Flow</h1>
        <p className="text-sm text-muted-foreground">This month's money in and out.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Income</div>
          <div className="font-display text-3xl font-bold tabular mt-2 text-[#30D158]">{formatEUR(summary.monthly_income)}</div>
        </div>
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Expenses</div>
          <div className="font-display text-3xl font-bold tabular mt-2 text-[#FF453A]">{formatEUR(summary.monthly_spent)}</div>
        </div>
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Savings Rate</div>
          <div className="font-display text-3xl font-bold tabular mt-2">{formatPct(summary.savings_rate)}</div>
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
                {data.map((d, i) => <Cell key={i} fill={d.c} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {byCat.length > 0 && (
        <div className="glass rounded-3xl p-6">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Top expense categories</div>
          <div className="space-y-2 mt-4">
            {byCat.slice(0, 10).map((c, i) => {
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

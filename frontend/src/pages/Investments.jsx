import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR } from "@/lib/format";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from "recharts";
import { TrendingUp } from "lucide-react";

const COLORS = ["#0A84FF", "#30D158", "#BF5AF2", "#FF9F0A", "#FF453A", "#64D2FF"];

export default function Investments() {
  const [accounts, setAccounts] = useState([]);
  useEffect(() => { api.get("/accounts").then((r) => setAccounts(r.data)); }, []);

  const investmentAccounts = accounts.filter((a) => a.type === "investment");
  const total = investmentAccounts.reduce((s, a) => s + a.balance, 0);
  const data = investmentAccounts.map((a) => ({ name: a.name, value: a.balance }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Investments</h1>
        <p className="text-sm text-muted-foreground">Portfolio across brokers.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass rounded-3xl p-7 lg:col-span-2">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Portfolio Value</div>
          <div data-testid="portfolio-value" className="font-display text-4xl md:text-5xl font-bold tabular mt-2">{formatEUR(total)}</div>
          <div className="text-sm text-muted-foreground mt-1">{investmentAccounts.length} investment {investmentAccounts.length === 1 ? "account" : "accounts"}</div>
          {data.length > 0 && (
            <div className="h-64 mt-4">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={data} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={3}>
                    {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatEUR(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass rounded-3xl p-7">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Holdings</div>
          {investmentAccounts.length === 0 ? (
            <div className="text-sm text-muted-foreground mt-4">
              No investment accounts. Add one in <span className="font-medium">Accounts</span>.
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {investmentAccounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-foreground/8 flex items-center justify-center">
                      <TrendingUp size={16} />
                    </div>
                    <div>
                      <div className="font-medium text-sm">{a.name}</div>
                      <div className="text-xs text-muted-foreground">{a.institution || "Broker"}</div>
                    </div>
                  </div>
                  <div className="font-semibold tabular">{formatEUR(a.balance)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="glass rounded-3xl p-6 text-sm text-muted-foreground">
        Want auto-syncing from DEGIRO, Trading212, Robinhood or others? Plaid Investments / GoCardless integration is on the roadmap — for now you can update balances manually here.
      </div>
    </div>
  );
}

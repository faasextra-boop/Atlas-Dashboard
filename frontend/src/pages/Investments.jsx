import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, apiErr } from "@/lib/format";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from "recharts";
import { TrendingUp, RefreshCw, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

const COLORS = ["#0A84FF", "#30D158", "#BF5AF2", "#FF9F0A", "#FF453A", "#64D2FF"];

export default function Investments() {
  const [accounts, setAccounts] = useState([]);
  const [holdings, setHoldings] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState({
    account_id: "", symbol: "", name: "", quantity: 1, avg_cost: 0, current_price: 0,
  });

  const load = async () => {
    const [a, h] = await Promise.all([api.get("/accounts"), api.get("/holdings")]);
    const invAccs = a.data.filter((x) => x.type === "investment");
    setAccounts(invAccs);
    setHoldings(h.data);
    if (!form.account_id && invAccs[0]) setForm((f) => ({ ...f, account_id: invAccs[0].id }));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const refresh = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/holdings/refresh-prices");
      if (data.updated === 0 && !data.message) {
        toast.warning(`No prices updated. Failed: ${(data.failed || []).join(", ") || "all"}`);
      } else if (data.message) toast.info(data.message);
      else {
        toast.success(`Refreshed ${data.updated}/${data.total}${data.failed?.length ? ` (failed: ${data.failed.join(", ")})` : ""}`);
      }
      load();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  const save = async (e) => {
    e.preventDefault();
    const body = {
      ...form,
      quantity: parseFloat(form.quantity) || 0,
      avg_cost: parseFloat(form.avg_cost) || 0,
      current_price: parseFloat(form.current_price) || 0,
    };
    try {
      if (edit) await api.put(`/holdings/${edit.id}`, body);
      else await api.post("/holdings", body);
      toast.success(edit ? "Updated" : "Holding added");
      setOpen(false); setEdit(null);
      setForm({ account_id: form.account_id, symbol: "", name: "", quantity: 1, avg_cost: 0, current_price: 0 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => {
    if (!window.confirm("Delete this holding?")) return;
    await api.delete(`/holdings/${id}`);
    load();
  };

  const openEdit = (h) => {
    setEdit(h);
    setForm({
      account_id: h.account_id, symbol: h.symbol, name: h.name || "",
      quantity: h.quantity, avg_cost: h.avg_cost, current_price: h.current_price,
    });
    setOpen(true);
  };

  const portfolioValue = holdings.reduce((s, h) => s + (h.current_price || 0) * (h.quantity || 0), 0)
    + accounts.filter((a) => !holdings.some((h) => h.account_id === a.id)).reduce((s, a) => s + a.balance, 0);

  const totalCost = holdings.reduce((s, h) => s + (h.avg_cost || 0) * (h.quantity || 0), 0);
  const totalValue = holdings.reduce((s, h) => s + (h.current_price || 0) * (h.quantity || 0), 0);
  const gain = totalValue - totalCost;
  const gainPct = totalCost > 0 ? (gain / totalCost) * 100 : 0;

  // Pie: group holdings by symbol; if no holdings, show by account
  const allocation = holdings.length
    ? holdings.map((h) => ({ name: h.symbol, value: (h.current_price || 0) * (h.quantity || 0) }))
        .filter((x) => x.value > 0)
    : accounts.map((a) => ({ name: a.name, value: a.balance })).filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Investments</h1>
          <p className="text-sm text-muted-foreground">Holdings, portfolio value, and live price refresh.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            data-testid="refresh-prices-btn"
            onClick={refresh} disabled={busy || holdings.length === 0}
            className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50"
          >
            <RefreshCw size={14} className={busy ? "animate-spin" : ""} /> {busy ? "Refreshing…" : "Refresh prices"}
          </button>
          <button
            data-testid="add-holding-btn"
            onClick={() => { setEdit(null); setOpen(true); }}
            disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Plus size={14} /> Add holding
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass rounded-3xl p-7 lg:col-span-2">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Portfolio Value</div>
          <div data-testid="portfolio-value" className="font-display text-4xl md:text-5xl font-bold tabular mt-2">{formatEUR(portfolioValue)}</div>
          {holdings.length > 0 && (
            <div className={`text-sm font-medium mt-1 ${gain >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
              {gain >= 0 ? "+" : ""}{formatEUR(gain)} ({gain >= 0 ? "+" : ""}{gainPct.toFixed(2)}%) unrealized
            </div>
          )}
          {allocation.length > 0 && (
            <div className="h-64 mt-4">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={3}>
                    {allocation.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatEUR(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="glass rounded-3xl p-7">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Accounts</div>
          {accounts.length === 0 ? (
            <div className="text-sm text-muted-foreground mt-4">
              Add an investment account in <span className="font-medium">Money</span> first.
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-foreground/8 flex items-center justify-center shrink-0">
                      <TrendingUp size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{a.name}</div>
                      <div className="text-xs text-muted-foreground truncate">{a.institution || "Broker"}</div>
                    </div>
                  </div>
                  <div className="font-semibold tabular">{formatEUR(a.balance)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Holdings table */}
      <div className="glass rounded-3xl p-2 overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="font-display text-lg font-semibold">Holdings ({holdings.length})</div>
          <div className="text-xs text-muted-foreground">Tap a row to edit · Prices via Yahoo Finance</div>
        </div>
        {holdings.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            No holdings yet. Click "Add holding" to add a stock or ETF (e.g. <code>VWCE.AS</code>, <code>AAPL</code>).
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {holdings.map((h) => {
              const value = (h.current_price || 0) * (h.quantity || 0);
              const cost = (h.avg_cost || 0) * (h.quantity || 0);
              const g = value - cost;
              const gPct = cost > 0 ? (g / cost) * 100 : 0;
              const acc = accounts.find((a) => a.id === h.account_id);
              return (
                <li
                  key={h.id}
                  onClick={() => openEdit(h)}
                  data-testid={`holding-row-${h.symbol}`}
                  className="grid grid-cols-12 items-center gap-3 px-4 py-3 hover:bg-foreground/5 rounded-2xl cursor-pointer"
                >
                  <div className="col-span-3">
                    <div className="font-semibold">{h.symbol}</div>
                    <div className="text-xs text-muted-foreground truncate">{h.name || acc?.name || "—"}</div>
                  </div>
                  <div className="col-span-2 text-sm tabular">{h.quantity}</div>
                  <div className="col-span-2 text-sm tabular text-muted-foreground">
                    @ {formatEUR(h.current_price || 0)}
                  </div>
                  <div className="col-span-2 text-sm tabular font-semibold">{formatEUR(value)}</div>
                  <div className={`col-span-2 text-sm tabular ${g >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
                    {g >= 0 ? "+" : ""}{formatEUR(g)}
                    <span className="text-xs ml-1">({gPct.toFixed(1)}%)</span>
                  </div>
                  <div className="col-span-1 text-right">
                    <button onClick={(e) => { e.stopPropagation(); del(h.id); }} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold">{edit ? "Edit holding" : "New holding"}</h2>
              <button type="button" onClick={() => setOpen(false)}><X size={16} /></button>
            </div>
            <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input data-testid="holding-symbol-input" placeholder="Symbol (e.g. VWCE.AS)"
                value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                className="px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
              <input placeholder="Name (optional)" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </div>
            <input data-testid="holding-qty-input" type="number" step="any" placeholder="Quantity"
              value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.01" placeholder="Avg cost per share"
                value={form.avg_cost} onChange={(e) => setForm({ ...form, avg_cost: e.target.value })}
                className="px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
              <input data-testid="holding-price-input" type="number" step="0.01" placeholder="Current price"
                value={form.current_price} onChange={(e) => setForm({ ...form, current_price: e.target.value })}
                className="px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </div>
            <div className="text-xs text-muted-foreground">
              Use Yahoo Finance symbols. EU ETFs end in <code>.AS</code> (Amsterdam), <code>.DE</code> (Xetra), <code>.L</code> (London). US stocks use plain ticker (e.g. <code>AAPL</code>).
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-holding-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">
                {edit ? "Save" : "Add"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

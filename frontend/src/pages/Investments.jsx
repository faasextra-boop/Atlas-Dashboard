import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, apiErr, formatDateNL } from "@/lib/format";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend, AreaChart, Area, XAxis, YAxis, LineChart, Line } from "recharts";
import { TrendingUp, RefreshCw, Plus, Trash2, X, Search, LineChart as LineChartIcon, Edit2 } from "lucide-react";
import { toast } from "sonner";

const COLORS = ["#0A84FF", "#30D158", "#BF5AF2", "#FF9F0A", "#FF453A", "#64D2FF"];

const TOOLTIP_STYLE = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 };
const PV_GRADIENT_AREA = { fontSize: 10 };
const RANGE_TABS_5 = [{l:"1M",d:30},{l:"3M",d:90},{l:"6M",d:180},{l:"1Y",d:365},{l:"5Y",d:365*5}];

const RANGES = [
  { l: "1M", days: 30 },
  { l: "3M", days: 90 },
  { l: "1Y", days: 365 },
  { l: "5Y", days: 365 * 5 },
];

export default function Investments() {
  const [accounts, setAccounts] = useState([]);
  const [holdings, setHoldings] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [detailHolding, setDetailHolding] = useState(null);
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState(90);
  const [histLoading, setHistLoading] = useState(false);
  const [form, setForm] = useState({
    account_id: "", symbol: "", name: "",
    quantity: "", avg_cost: "", current_price: "", purchase_date: "",
  });
  const [lookingUp, setLookingUp] = useState(false);

  const load = async () => {
    const [a, h] = await Promise.all([api.get("/accounts"), api.get("/holdings")]);
    const invAccs = a.data.filter((x) => x.type === "investment");
    setAccounts(invAccs);
    setHoldings(h.data);
    if (!form.account_id && invAccs[0]) setForm((f) => ({ ...f, account_id: invAccs[0].id }));
  };
  useEffect(() => { load(); }, []);

  const loadHistory = async () => {
    if (holdings.length === 0) { setHistory([]); return; }
    setHistLoading(true);
    try {
      const { data } = await api.get(`/holdings/history?days=${range}`);
      setHistory(data);
    } catch (err) {
      console.warn("Holdings history fetch failed:", err);
      setHistory([]);
    }
    finally { setHistLoading(false); }
  };
  useEffect(() => { loadHistory(); /* eslint-disable-next-line */ }, [range, holdings.length]);

  const refresh = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/holdings/refresh-prices");
      if (data.message) toast.info(data.message);
      else toast.success(`Refreshed ${data.updated}/${data.total}${data.failed?.length ? ` (failed: ${data.failed.join(", ")})` : ""}`);
      load();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  const lookupHistorical = async () => {
    if (!form.symbol) { toast.warning("Enter a symbol first"); return; }
    setLookingUp(true);
    try {
      // current price
      const cur = await api.get(`/holdings/lookup?symbol=${encodeURIComponent(form.symbol)}`);
      const patch = { current_price: cur.data.price };
      if (cur.data.name && !form.name) patch.name = cur.data.name;
      // historical if purchase_date set
      if (form.purchase_date) {
        try {
          const hist = await api.get(`/holdings/lookup?symbol=${encodeURIComponent(form.symbol)}&date_str=${form.purchase_date}`);
          patch.avg_cost = hist.data.price;
        } catch (e) {
          toast.warning("Could not find historical price — enter avg cost manually");
        }
      }
      setForm((f) => ({ ...f, ...patch }));
      toast.success(form.purchase_date ? "Filled current + purchase price" : "Filled current price");
    } catch (err) { toast.error(apiErr(err)); }
    finally { setLookingUp(false); }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.quantity || parseFloat(form.quantity) <= 0) {
      toast.warning("Enter a valid quantity"); return;
    }
    // Auto-create a default Brokerage account on first holding if user has none yet
    let accountId = form.account_id;
    if (!accountId) {
      try {
        const { data: acc } = await api.post("/accounts", {
          name: "Brokerage", type: "investment", currency: "EUR", balance: 0,
        });
        accountId = acc.id;
      } catch (err) {
        toast.error("Could not create investment account: " + apiErr(err));
        return;
      }
    }
    const body = {
      account_id: accountId,
      symbol: form.symbol,
      name: form.name,
      quantity: parseFloat(form.quantity) || 0,
      avg_cost: parseFloat(form.avg_cost) || 0,
      current_price: parseFloat(form.current_price) || 0,
      purchase_date: form.purchase_date || null,
    };
    try {
      if (edit) await api.put(`/holdings/${edit.id}`, body);
      else await api.post("/holdings", body);
      toast.success(edit ? "Updated" : "Holding added");
      setOpen(false); setEdit(null);
      setForm({ account_id: accountId, symbol: "", name: "", quantity: "", avg_cost: "", current_price: "", purchase_date: "" });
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
      quantity: String(h.quantity), avg_cost: String(h.avg_cost), current_price: String(h.current_price),
      purchase_date: h.purchase_date || "",
    });
    setOpen(true);
  };

  const portfolioValue = holdings.reduce((s, h) => s + (h.current_price || 0) * (h.quantity || 0), 0)
    + accounts.filter((a) => !holdings.some((h) => h.account_id === a.id)).reduce((s, a) => s + a.balance, 0);

  const totalCost = holdings.reduce((s, h) => s + (h.avg_cost || 0) * (h.quantity || 0), 0);
  const totalValue = holdings.reduce((s, h) => s + (h.current_price || 0) * (h.quantity || 0), 0);
  const gain = totalValue - totalCost;
  const gainPct = totalCost > 0 ? (gain / totalCost) * 100 : 0;

  const allocation = holdings.length
    ? holdings.map((h) => ({ name: h.symbol, value: (h.current_price || 0) * (h.quantity || 0) }))
        .filter((x) => x.value > 0)
    : accounts.map((a) => ({ name: a.name, value: a.balance })).filter((x) => x.value > 0);

  // Range delta
  const rangeStart = history[0]?.value || 0;
  const rangeEnd = history[history.length - 1]?.value || 0;
  const rangeDelta = rangeEnd - rangeStart;
  const rangeDeltaPct = rangeStart > 0 ? (rangeDelta / rangeStart) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Investments</h1>
          <p className="text-sm text-muted-foreground">Holdings with historical cost basis & live prices.</p>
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
            className="px-4 py-2.5 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2"
          >
            <Plus size={14} /> Add holding
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass rounded-3xl p-7 lg:col-span-2">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Portfolio Value</div>
              <div data-testid="portfolio-value" className="font-display text-4xl md:text-5xl font-bold tabular mt-2">{formatEUR(portfolioValue)}</div>
              {holdings.length > 0 && (
                <div className={`text-sm font-medium mt-1 ${gain >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
                  {gain >= 0 ? "+" : ""}{formatEUR(gain)} ({gain >= 0 ? "+" : ""}{gainPct.toFixed(2)}%) all-time
                </div>
              )}
            </div>
            <div className="flex gap-1 p-1 bg-foreground/5 rounded-full">
              {RANGES.map((r) => (
                <button key={r.l} onClick={() => setRange(r.days)}
                  data-testid={`range-${r.l}`}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition ${range === r.days ? "bg-foreground text-background" : "hover:bg-foreground/10"}`}>
                  {r.l}
                </button>
              ))}
            </div>
          </div>
          {history.length > 0 && (
            <div className="mt-2 text-xs text-muted-foreground">
              <span className={`font-medium ${rangeDelta >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
                {rangeDelta >= 0 ? "+" : ""}{formatEUR(rangeDelta)} ({rangeDelta >= 0 ? "+" : ""}{rangeDeltaPct.toFixed(2)}%)
              </span>
              {" "}in this range
            </div>
          )}
          {histLoading ? (
            <div className="h-64 mt-3 flex items-center justify-center text-sm text-muted-foreground">Loading history…</div>
          ) : history.length > 0 ? (
            <div className="h-64 mt-3">
              <ResponsiveContainer>
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="pv" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0A84FF" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#0A84FF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}
                    interval="preserveStartEnd" minTickGap={50} />
                  <YAxis hide domain={["dataMin", "dataMax"]} />
                  <Tooltip contentStyle={TOOLTIP_STYLE}
                    formatter={(v) => formatEUR(v)} />
                  <Area dataKey="value" stroke="#0A84FF" strokeWidth={2.5} fill="url(#pv)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : allocation.length > 0 ? (
            <div className="h-56 mt-3">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={50} outerRadius={84} paddingAngle={3}>
                    {allocation.map((a, i) => <Cell key={a.name} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatEUR(v)} contentStyle={TOOLTIP_STYLE} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </div>

        <div className="glass rounded-3xl p-7">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Allocation</div>
          {allocation.length === 0 ? (
            <div className="text-sm text-muted-foreground mt-4">Add holdings to see allocation.</div>
          ) : (
            <div className="h-56 mt-2">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={44} outerRadius={74} paddingAngle={4}>
                    {allocation.map((a, i) => <Cell key={a.name} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatEUR(v)} contentStyle={TOOLTIP_STYLE} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Holdings table */}
      <div className="glass rounded-3xl p-2 overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="font-display text-lg font-semibold">Holdings ({holdings.length})</div>
          <div className="text-xs text-muted-foreground">Tap a row to view chart · Prices via Yahoo Finance</div>
        </div>
        {holdings.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            No holdings yet. Click "Add holding" to add a stock or ETF.
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {holdings.map((h) => {
              const value = (h.current_price || 0) * (h.quantity || 0);
              const cost = (h.avg_cost || 0) * (h.quantity || 0);
              const g = value - cost;
              const gPct = cost > 0 ? (g / cost) * 100 : 0;
              return (
                <li
                  key={h.id}
                  onClick={() => setDetailHolding(h)}
                  data-testid={`holding-row-${h.symbol}`}
                  className="grid grid-cols-12 items-center gap-3 px-4 py-3 hover:bg-foreground/5 rounded-2xl cursor-pointer"
                >
                  <div className="col-span-3">
                    <div className="font-semibold flex items-center gap-1.5">{h.symbol} <LineChartIcon size={12} className="text-muted-foreground" /></div>
                    <div className="text-xs text-muted-foreground truncate">{h.name || "—"}</div>
                    {h.purchase_date && (
                      <div className="text-[10px] text-muted-foreground mt-0.5">Since {formatDateNL(h.purchase_date)}</div>
                    )}
                  </div>
                  <div className="col-span-2 text-sm tabular">{h.quantity} <span className="text-xs text-muted-foreground">shares</span></div>
                  <div className="col-span-2 text-sm tabular text-muted-foreground">
                    @ {formatEUR(h.current_price || 0)}
                  </div>
                  <div className="col-span-2 text-sm tabular font-semibold">{formatEUR(value)}</div>
                  <div className={`col-span-2 text-sm tabular ${g >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
                    {g >= 0 ? "+" : ""}{formatEUR(g)}
                    <span className="text-xs ml-1">({gPct.toFixed(1)}%)</span>
                  </div>
                  <div className="col-span-1 flex justify-end gap-1">
                    <button onClick={(e) => { e.stopPropagation(); openEdit(h); }} className="p-1.5 text-muted-foreground hover:text-foreground" title="Edit">
                      <Edit2 size={14} />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); del(h.id); }} className="p-1.5 text-muted-foreground hover:text-[#FF453A]" title="Delete">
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
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold">{edit ? "Edit holding" : "Add holding"}</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-1.5"><X size={16} /></button>
            </div>

            <div>
              <Label>Broker account</Label>
              {accounts.length === 0 ? (
                <div className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border text-sm text-muted-foreground">
                  We&apos;ll create a <strong className="text-foreground">Brokerage</strong> account for you automatically.
                  <div className="text-xs mt-1 opacity-80">You can rename it later from Money → Accounts.</div>
                </div>
              ) : (
                <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              )}
              {accounts.length > 0 && (
                <Help>Which broker is this in? Rename or add accounts from the Money page.</Help>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1">
                <Label>Symbol</Label>
                <input data-testid="holding-symbol-input" placeholder="VWCE.AS"
                  value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
              </div>
              <div className="col-span-2">
                <Label>Name (optional)</Label>
                <div className="flex gap-2">
                  <input placeholder="Auto-filled on lookup" value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="flex-1 px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
                  <button type="button" onClick={lookupHistorical} disabled={lookingUp || !form.symbol}
                    data-testid="lookup-price-btn"
                    className="px-3 py-3 rounded-xl border border-border text-sm flex items-center gap-1 hover:bg-foreground/5 disabled:opacity-50 shrink-0">
                    <Search size={14} /> {lookingUp ? "…" : "Lookup"}
                  </button>
                </div>
              </div>
            </div>
            <Help>Use Yahoo Finance tickers. EU ETFs end in <code>.AS</code> (Amsterdam), <code>.DE</code> (Xetra), <code>.L</code> (London). US stocks use plain tickers (<code>AAPL</code>). <strong>Tap Lookup</strong> to auto-fill the name and current price.</Help>

            <div>
              <Label>Quantity (number of shares)</Label>
              <input data-testid="holding-qty-input" type="number" step="any" placeholder="e.g. 10"
                value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </div>

            <div>
              <Label>Purchase date (optional — for accurate cost basis)</Label>
              <input type="date" value={form.purchase_date}
                onChange={(e) => setForm({ ...form, purchase_date: e.target.value })}
                data-testid="holding-date-input"
                max={new Date().toISOString().slice(0, 10)}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
              <Help>If you bought 5 years ago, set the date here and click Lookup — we'll fetch the historical price automatically.</Help>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Avg cost per share (€)</Label>
                <input type="number" step="0.01" placeholder="What you paid"
                  value={form.avg_cost} onChange={(e) => setForm({ ...form, avg_cost: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
              </div>
              <div>
                <Label>Current price (€)</Label>
                <input data-testid="holding-price-input" type="number" step="0.01" placeholder="Today's price"
                  value={form.current_price} onChange={(e) => setForm({ ...form, current_price: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-holding-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">
                {edit ? "Save" : "Add holding"}
              </button>
            </div>
          </form>
        </div>
      )}
      {detailHolding && (
        <HoldingDetail holding={detailHolding} onClose={() => setDetailHolding(null)} onEdit={openEdit} />
      )}
    </div>
  );
}

function HoldingDetail({ holding, onClose, onEdit }) {
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState(90);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get(`/holdings/${holding.id}/history?days=${range}`)
      .then((r) => setHistory(r.data))
      .catch(() => setHistory([]))
      .finally(() => setLoading(false));
  }, [holding.id, range]);

  const startPrice = history[0]?.price || holding.avg_cost || 0;
  const endPrice = history[history.length - 1]?.price || holding.current_price || 0;
  const delta = endPrice - startPrice;
  const deltaPct = startPrice > 0 ? (delta / startPrice) * 100 : 0;
  const value = endPrice * (holding.quantity || 0);

  return (
    <div className="fixed inset-0 z-50 bg-foreground/10 backdrop-blur-lg flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="font-display text-3xl font-bold">{holding.symbol}</div>
            <div className="text-sm text-muted-foreground">{holding.name || "—"}</div>
            <div className="mt-3 flex items-baseline gap-3 flex-wrap">
              <div className="font-display text-2xl font-bold tabular">{formatEUR(endPrice)}</div>
              <div className={`text-sm font-medium ${delta >= 0 ? "text-[#30D158]" : "text-[#FF453A]"}`}>
                {delta >= 0 ? "+" : ""}{formatEUR(delta)} ({deltaPct.toFixed(2)}%) range
              </div>
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {holding.quantity} shares · Value: <span className="font-semibold text-foreground">{formatEUR(value)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 p-1 bg-foreground/5 rounded-full">
              {[{l:"1M",d:30},{l:"3M",d:90},{l:"6M",d:180},{l:"1Y",d:365},{l:"5Y",d:365*5}].map((r) => (
                <button key={r.l} onClick={() => setRange(r.d)}
                  data-testid={`stock-range-${r.l}`}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${range === r.d ? "bg-foreground text-background" : "hover:bg-foreground/10"}`}>
                  {r.l}
                </button>
              ))}
            </div>
            <button onClick={() => { onClose(); onEdit(holding); }} className="p-2 rounded-full hover:bg-foreground/5">
              <Edit2 size={15} />
            </button>
            <button onClick={onClose} className="p-2 rounded-full hover:bg-foreground/5"><X size={15} /></button>
          </div>
        </div>
        <div className="h-72 mt-6">
          {loading ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">Loading…</div>
          ) : history.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">No history data for this symbol.</div>
          ) : (
            <ResponsiveContainer>
              <LineChart data={history}>
                <XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}
                  interval="preserveStartEnd" minTickGap={60} />
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v, n) => n === "price" ? formatEUR(v) : formatEUR(v)}
                  labelFormatter={(l) => l}
                />
                <Line dataKey="price" stroke={delta >= 0 ? "#30D158" : "#FF453A"} strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        {holding.purchase_date && (
          <div className="mt-4 px-4 py-3 rounded-2xl bg-foreground/5 text-sm">
            <span className="text-muted-foreground">Purchased</span> {formatDateNL(holding.purchase_date)}
            <span className="text-muted-foreground ml-3">@ {formatEUR(holding.avg_cost)}</span>
            <span className="ml-3">All-time: <span className={`font-semibold ${endPrice >= holding.avg_cost ? "text-[#30D158]" : "text-[#FF453A]"}`}>
              {endPrice >= holding.avg_cost ? "+" : ""}{((endPrice - holding.avg_cost) / holding.avg_cost * 100).toFixed(2)}%
            </span></span>
          </div>
        )}
      </div>
    </div>
  );
}

function Label({ children }) {
  return <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-1.5 font-semibold">{children}</div>;
}
function Help({ children }) {
  return <div className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{children}</div>;
}

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, formatDateNL, apiErr } from "@/lib/format";
import { toast } from "sonner";
import { Plus, Trash2, Search, Upload, Sparkles } from "lucide-react";
import CSVImportModal from "@/components/atlas/CSVImportModal";

export default function Transactions() {
  const [txs, setTxs] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [cats, setCats] = useState([]);
  const [open, setOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [q, setQ] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [form, setForm] = useState({
    account_id: "", date: new Date().toISOString().slice(0, 10),
    description: "", category: "Uncategorized", amount: -10,
  });

  const load = async () => {
    const params = {};
    if (q) params.q = q;
    if (filterCat) params.category = filterCat;
    const [tx, ac, ct] = await Promise.all([
      api.get("/transactions", { params }),
      api.get("/accounts"),
      api.get("/categories"),
    ]);
    setTxs(tx.data);
    setAccounts(ac.data);
    setCats(ct.data);
    if (!form.account_id && ac.data[0]) setForm((f) => ({ ...f, account_id: ac.data[0].id }));
  };
  useEffect(() => { load(); }, [q, filterCat]);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.post("/transactions", {
        ...form, amount: parseFloat(form.amount) || 0,
      });
      toast.success("Transaction added");
      setOpen(false);
      setForm({ ...form, description: "", amount: -10 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => {
    await api.delete(`/transactions/${id}`);
    toast.success("Deleted");
    load();
  };

  const aiCategorize = async () => {
    setAiBusy(true);
    try {
      const { data } = await api.post("/transactions/ai-categorize");
      if (data.total_pending === 0) {
        toast.info("Nothing to categorize");
      } else {
        toast.success(`Auto-categorized ${data.updated} of ${data.total_pending}`);
      }
      load();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setAiBusy(false); }
  };

  const pendingCount = txs.filter((t) => t.category === "Uncategorized").length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Transactions</h1>
          <p className="text-sm text-muted-foreground">Every euro in & out.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {pendingCount > 0 && (
            <button
              data-testid="ai-categorize-btn"
              onClick={aiCategorize} disabled={aiBusy}
              className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50"
            >
              <Sparkles size={15} /> {aiBusy ? "Thinking…" : `AI categorize (${pendingCount})`}
            </button>
          )}
          <button
            data-testid="csv-import-btn"
            onClick={() => setCsvOpen(true)} disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50"
          >
            <Upload size={15} /> Import CSV
          </button>
          <button
            data-testid="add-tx-btn"
            onClick={() => setOpen(true)}
            disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Plus size={16} /> Add transaction
          </button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            data-testid="search-tx-input"
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Search transactions…"
            className="w-full pl-9 pr-4 py-2.5 rounded-full bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring text-sm"
          />
        </div>
        <select
          value={filterCat} onChange={(e) => setFilterCat(e.target.value)}
          className="px-4 py-2.5 rounded-full bg-secondary/40 border border-border focus:outline-none text-sm"
        >
          <option value="">All categories</option>
          {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
      </div>

      {accounts.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">
          Add an account first to start tracking transactions.
        </div>
      ) : txs.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">No transactions yet.</div>
      ) : (
        <div className="glass rounded-3xl p-2 overflow-hidden">
          <ul className="divide-y divide-border/60">
            {txs.map((t) => {
              const acc = accounts.find((a) => a.id === t.account_id);
              return (
                <li key={t.id} className="grid grid-cols-12 items-center gap-3 px-4 py-3 hover:bg-foreground/5 rounded-2xl">
                  <div className="col-span-2 text-xs text-muted-foreground tabular">{formatDateNL(t.date)}</div>
                  <div className="col-span-5 min-w-0">
                    <div className="font-medium truncate text-sm">{t.description}</div>
                    <div className="text-xs text-muted-foreground truncate">{acc?.name || "—"}</div>
                  </div>
                  <div className="col-span-3 text-xs">
                    <span className="px-2 py-1 rounded-full bg-foreground/8">{t.category}</span>
                  </div>
                  <div className={`col-span-1 text-right tabular font-semibold text-sm ${t.amount < 0 ? "" : "text-[#30D158]"}`}>
                    {t.amount < 0 ? "" : "+"}{formatEUR(t.amount)}
                  </div>
                  <div className="col-span-1 text-right">
                    <button onClick={() => del(t.id)} data-testid={`del-tx-${t.id}`} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold">New transaction</h2>
            <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <input data-testid="tx-date-input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            <input data-testid="tx-desc-input" placeholder="Description" value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border">
              {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              <option value="Uncategorized">Uncategorized</option>
            </select>
            <input data-testid="tx-amount-input" type="number" step="0.01" placeholder="Amount (negative = expense)"
              value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            <div className="text-xs text-muted-foreground">Tip: negative amount = expense, positive = income.</div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-tx-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState, useRef } from "react";
import { api, API_BASE } from "@/lib/api";
import { formatEUR, formatDateNL, apiErr } from "@/lib/format";
import { toast } from "sonner";
import {
  Plus, Trash2, Search, Upload, Sparkles, Building2, Wallet, TrendingUp,
  CreditCard, Paperclip, X, ChevronRight, ChevronDown
} from "lucide-react";
import CSVImportModal from "@/components/atlas/CSVImportModal";

const ACC_TYPES = [
  { v: "checking", l: "Checking", icon: Building2 },
  { v: "savings", l: "Savings", icon: Wallet },
  { v: "cash", l: "Cash", icon: Wallet },
  { v: "investment", l: "Investment", icon: TrendingUp },
  { v: "credit_card", l: "Credit Card", icon: CreditCard },
  { v: "loan", l: "Loan", icon: CreditCard },
];

export default function Money() {
  const [accounts, setAccounts] = useState([]);
  const [txs, setTxs] = useState([]);
  const [cats, setCats] = useState([]);
  const [accOpen, setAccOpen] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [q, setQ] = useState("");
  const [filterAcc, setFilterAcc] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [receiptViewer, setReceiptViewer] = useState(null);
  const [accForm, setAccForm] = useState({ name: "", type: "checking", institution: "", balance: 0 });
  const [txForm, setTxForm] = useState({
    account_id: "", date: new Date().toISOString().slice(0, 10),
    description: "", category: "Uncategorized", amount: -10,
  });
  const [accExpanded, setAccExpanded] = useState(true);

  const load = async () => {
    const params = {};
    if (q) params.q = q;
    if (filterCat) params.category = filterCat;
    if (filterAcc) params.account_id = filterAcc;
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    const [a, t, c] = await Promise.all([
      api.get("/accounts"),
      api.get("/transactions", { params }),
      api.get("/categories"),
    ]);
    setAccounts(a.data);
    setTxs(t.data);
    setCats(c.data);
    if (!txForm.account_id && a.data[0]) setTxForm((f) => ({ ...f, account_id: a.data[0].id }));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [q, filterCat, filterAcc, dateFrom, dateTo]);

  // Accounts
  const saveAccount = async (e) => {
    e.preventDefault();
    try {
      await api.post("/accounts", { ...accForm, balance: parseFloat(accForm.balance) || 0 });
      toast.success("Account added");
      setAccOpen(false);
      setAccForm({ name: "", type: "checking", institution: "", balance: 0 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };
  const delAccount = async (id) => {
    if (!window.confirm("Delete this account and all its transactions?")) return;
    await api.delete(`/accounts/${id}`);
    toast.success("Deleted"); load();
  };

  // Transactions
  const saveTx = async (e) => {
    e.preventDefault();
    try {
      await api.post("/transactions", { ...txForm, amount: parseFloat(txForm.amount) || 0 });
      toast.success("Transaction added");
      setTxOpen(false);
      setTxForm({ ...txForm, description: "", amount: -10 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };
  const delTx = async (id) => { await api.delete(`/transactions/${id}`); toast.success("Deleted"); load(); };

  const aiCategorize = async () => {
    setAiBusy(true);
    try {
      const { data } = await api.post("/transactions/ai-categorize");
      if (data.total_pending === 0) toast.info("Nothing to categorize");
      else toast.success(`AI categorized ${data.updated}/${data.total_pending}`);
      load();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setAiBusy(false); }
  };

  const pendingCount = txs.filter((t) => t.category === "Uncategorized").length;

  // Aggregates
  const netAssets = accounts.reduce((s, a) =>
    s + (["credit_card", "loan"].includes(a.type) ? -Math.abs(a.balance) : a.balance), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Money</h1>
          <p className="text-sm text-muted-foreground">All your accounts and every transaction.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {pendingCount > 0 && (
            <button data-testid="ai-categorize-btn" onClick={aiCategorize} disabled={aiBusy}
              className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50">
              <Sparkles size={15} /> {aiBusy ? "Thinking…" : `AI categorize (${pendingCount})`}
            </button>
          )}
          <button data-testid="csv-import-btn" onClick={() => setCsvOpen(true)} disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50">
            <Upload size={15} /> Import CSV
          </button>
          <button data-testid="add-account-btn" onClick={() => setAccOpen(true)}
            className="px-4 py-2.5 rounded-full border border-border text-sm font-medium flex items-center gap-2 hover:bg-foreground/5">
            <Plus size={15} /> Add account
          </button>
          <button data-testid="add-tx-btn" onClick={() => setTxOpen(true)} disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2 disabled:opacity-50">
            <Plus size={15} /> Add transaction
          </button>
        </div>
      </div>

      {/* Accounts */}
      <div className="glass rounded-3xl p-6">
        <button onClick={() => setAccExpanded((v) => !v)} className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2">
            {accExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            <h2 className="font-display text-xl font-semibold">Accounts</h2>
            <span className="text-xs text-muted-foreground">({accounts.length})</span>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Net assets</div>
            <div className="font-display text-xl font-bold tabular">{formatEUR(netAssets)}</div>
          </div>
        </button>

        {accExpanded && (
          accounts.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">No accounts yet. Add your first one.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">
              {accounts.map((a) => {
                const t = ACC_TYPES.find((x) => x.v === a.type) || ACC_TYPES[0];
                const Icon = t.icon;
                const negative = a.type === "credit_card" || a.type === "loan";
                return (
                  <div key={a.id} className="rounded-2xl p-4 border border-border/60 hover:border-foreground/30 transition">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-foreground/8 flex items-center justify-center shrink-0">
                          <Icon size={16} strokeWidth={1.5} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{a.name}</div>
                          <div className="text-xs text-muted-foreground truncate">{a.institution || t.l}</div>
                        </div>
                      </div>
                      <button onClick={() => delAccount(a.id)} className="p-1 text-muted-foreground hover:text-[#FF453A]">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className={`mt-3 font-display text-xl font-bold tabular ${negative ? "text-[#FF453A]" : ""}`}>
                      {formatEUR(a.balance)}
                    </div>
                    <button
                      onClick={() => setFilterAcc(filterAcc === a.id ? "" : a.id)}
                      className={`mt-2 text-xs ${filterAcc === a.id ? "font-semibold" : "text-muted-foreground"} hover:text-foreground`}>
                      {filterAcc === a.id ? "Clear filter" : "View transactions →"}
                    </button>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input data-testid="search-tx-input" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Search transactions…"
            className="w-full pl-9 pr-4 py-2.5 rounded-full bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring text-sm" />
        </div>
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)}
          className="px-4 py-2.5 rounded-full bg-secondary/40 border border-border text-sm">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
        <div className="flex items-center gap-1.5">
          <input
            data-testid="date-from-input" type="date" value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2.5 rounded-full bg-secondary/40 border border-border text-sm"
            title="From"
          />
          <span className="text-muted-foreground text-sm">→</span>
          <input
            data-testid="date-to-input" type="date" value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2.5 rounded-full bg-secondary/40 border border-border text-sm"
            title="To"
          />
        </div>
        <DateRangePresets onPick={(from, to) => { setDateFrom(from); setDateTo(to); }} />
        {(filterAcc || dateFrom || dateTo) && (
          <button
            onClick={() => { setFilterAcc(""); setDateFrom(""); setDateTo(""); }}
            data-testid="clear-filters-btn"
            className="px-3 py-2.5 rounded-full bg-foreground/10 text-sm flex items-center gap-1"
          >
            Clear <X size={13} />
          </button>
        )}
      </div>

      {/* Transactions */}
      {accounts.length === 0 ? null : txs.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground text-sm">No transactions match.</div>
      ) : (
        <div className="glass rounded-3xl p-2 overflow-hidden">
          <ul className="divide-y divide-border/60">
            {txs.map((t) => {
              const acc = accounts.find((a) => a.id === t.account_id);
              return (
                <li key={t.id} className="grid grid-cols-12 items-center gap-3 px-4 py-3 hover:bg-foreground/5 rounded-2xl">
                  <div className="col-span-2 text-xs text-muted-foreground tabular">{formatDateNL(t.date)}</div>
                  <div className="col-span-5 min-w-0 flex items-center gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate text-sm">{t.description}</div>
                      <div className="text-xs text-muted-foreground truncate">{acc?.name || "—"}</div>
                    </div>
                    {t.receipt_path && (
                      <button
                        onClick={() => setReceiptViewer(t)}
                        data-testid={`view-receipt-${t.id}`}
                        className="p-1 text-[#0A84FF] shrink-0" title="View receipt">
                        <Paperclip size={13} />
                      </button>
                    )}
                  </div>
                  <div className="col-span-3 text-xs">
                    <span className="px-2 py-1 rounded-full bg-foreground/8">{t.category}</span>
                  </div>
                  <div className={`col-span-1 text-right tabular font-semibold text-sm ${t.amount < 0 ? "" : "text-[#30D158]"}`}>
                    {t.amount < 0 ? "" : "+"}{formatEUR(t.amount)}
                  </div>
                  <div className="col-span-1 flex justify-end gap-1">
                    <ReceiptUploadButton tx={t} onDone={load} />
                    <button onClick={() => delTx(t.id)} data-testid={`del-tx-${t.id}`} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Account modal */}
      {accOpen && (
        <Modal onClose={() => setAccOpen(false)}>
          <form onSubmit={saveAccount} className="space-y-4">
            <h2 className="font-display text-2xl font-bold">New account</h2>
            <Field label="Account name">
              <input data-testid="account-name-input" required placeholder="e.g. ABN AMRO Checking"
                value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <Field label="Institution (optional)">
              <input placeholder="e.g. ABN AMRO, ING, DEGIRO"
                value={accForm.institution} onChange={(e) => setAccForm({ ...accForm, institution: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <Field label="Account type">
              <select data-testid="account-type-select" value={accForm.type}
                onChange={(e) => setAccForm({ ...accForm, type: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border">
                {ACC_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
              </select>
            </Field>
            <Field label="Starting balance (€)">
              <input data-testid="account-balance-input" type="number" step="0.01" placeholder="0.00"
                value={accForm.balance} onChange={(e) => setAccForm({ ...accForm, balance: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAccOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-account-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Save</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Transaction modal */}
      {txOpen && (
        <Modal onClose={() => setTxOpen(false)}>
          <form onSubmit={saveTx} className="space-y-4">
            <h2 className="font-display text-2xl font-bold">New transaction</h2>
            <Field label="Account">
              <select value={txForm.account_id} onChange={(e) => setTxForm({ ...txForm, account_id: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Date">
              <input data-testid="tx-date-input" type="date" value={txForm.date}
                onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Description">
              <input data-testid="tx-desc-input" placeholder="e.g. Albert Heijn" value={txForm.description}
                onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Category">
              <select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border">
                {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                <option value="Uncategorized">Uncategorized</option>
              </select>
            </Field>
            <Field label="Amount (€) — negative = expense, positive = income">
              <input data-testid="tx-amount-input" type="number" step="0.01" placeholder="e.g. -23.45"
                value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <div className="text-xs text-muted-foreground">You can attach a receipt photo after saving.</div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTxOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-tx-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Save</button>
            </div>
          </form>
        </Modal>
      )}

      <CSVImportModal open={csvOpen} onClose={() => setCsvOpen(false)} accounts={accounts} onDone={load} />

      {receiptViewer && (
        <ReceiptViewer tx={receiptViewer} onClose={() => setReceiptViewer(null)} onDelete={load} />
      )}
    </div>
  );
}

function Modal({ children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md">
        {children}
      </div>
    </div>
  );
}

function ReceiptUploadButton({ tx, onDone }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post(`/transactions/${tx.id}/receipt`, fd);
      toast.success("Receipt attached");
      onDone();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  if (tx.receipt_path) return null;
  return (
    <>
      <button
        onClick={() => ref.current?.click()}
        disabled={busy}
        data-testid={`upload-receipt-${tx.id}`}
        className="p-1.5 text-muted-foreground hover:text-foreground transition disabled:opacity-50"
        title="Attach receipt photo"
      >
        <Paperclip size={14} />
      </button>
      <input ref={ref} type="file" accept="image/*,.pdf" hidden
        onChange={(e) => upload(e.target.files?.[0])} />
    </>
  );
}

function ReceiptViewer({ tx, onClose, onDelete }) {
  const [blob, setBlob] = useState(null);
  useEffect(() => {
    let url;
    api.get(`/files/${tx.receipt_path}`, { responseType: "blob" })
      .then((r) => { url = URL.createObjectURL(r.data); setBlob(url); })
      .catch(() => toast.error("Could not load receipt"));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [tx.receipt_path]);

  const del = async () => {
    if (!window.confirm("Remove this receipt?")) return;
    try {
      await api.delete(`/transactions/${tx.id}/receipt`);
      toast.success("Receipt removed");
      onDelete();
      onClose();
    } catch (err) { toast.error(apiErr(err)); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-foreground/10 backdrop-blur-lg flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-4 max-w-2xl w-full">
        <div className="flex items-center justify-between mb-3 px-2">
          <div>
            <div className="font-semibold">{tx.description}</div>
            <div className="text-xs text-muted-foreground">{formatDateNL(tx.date)} · {formatEUR(tx.amount)}</div>
          </div>
          <div className="flex gap-2">
            <button onClick={del} data-testid="delete-receipt-btn" className="px-3 py-1.5 rounded-full text-sm text-[#FF453A] hover:bg-[#FF453A]/10">Remove</button>
            <button onClick={onClose} className="px-3 py-1.5 rounded-full text-sm hover:bg-foreground/5"><X size={14} /></button>
          </div>
        </div>
        {blob ? (
          tx.receipt_path?.endsWith(".pdf") ? (
            <iframe src={blob} className="w-full h-[70vh] rounded-2xl" title="receipt" />
          ) : (
            <img src={blob} alt="receipt" className="w-full max-h-[70vh] object-contain rounded-2xl" />
          )
        ) : (
          <div className="text-center py-12 text-muted-foreground text-sm">Loading…</div>
        )}
      </div>
    </div>
  );
}
function DateRangePresets({ onPick }) {
  const presets = [
    { l: "30d", days: 30 },
    { l: "90d", days: 90 },
    { l: "YTD", ytd: true },
    { l: "1y", days: 365 },
  ];
  const apply = (p) => {
    const to = new Date().toISOString().slice(0, 10);
    let from;
    if (p.ytd) {
      const d = new Date(); d.setMonth(0); d.setDate(1);
      from = d.toISOString().slice(0, 10);
    } else {
      const d = new Date(); d.setDate(d.getDate() - p.days);
      from = d.toISOString().slice(0, 10);
    }
    onPick(from, to);
  };
  return (
    <div className="flex gap-1">
      {presets.map((p) => (
        <button
          key={p.l} onClick={() => apply(p)}
          data-testid={`preset-${p.l}`}
          className="px-2.5 py-1.5 rounded-full border border-border text-xs hover:bg-foreground/5"
        >
          {p.l}
        </button>
      ))}
    </div>
  );
}


function Field({ label, children }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-1.5 font-semibold">{label}</div>
      {children}
    </div>
  );
}


import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR } from "@/lib/format";
import { toast } from "sonner";
import { Plus, Trash2, Building2, Wallet, TrendingUp, CreditCard, Upload } from "lucide-react";
import { apiErr } from "@/lib/format";
import CSVImportModal from "@/components/atlas/CSVImportModal";

const TYPES = [
  { v: "checking", l: "Checking", icon: Building2 },
  { v: "savings", l: "Savings", icon: Wallet },
  { v: "cash", l: "Cash", icon: Wallet },
  { v: "investment", l: "Investment", icon: TrendingUp },
  { v: "credit_card", l: "Credit Card", icon: CreditCard },
  { v: "loan", l: "Loan", icon: CreditCard },
];

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [open, setOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "checking", institution: "", balance: 0 });

  const load = async () => {
    const { data } = await api.get("/accounts");
    setAccounts(data);
  };
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.post("/accounts", { ...form, balance: parseFloat(form.balance) || 0 });
      toast.success("Account added");
      setOpen(false);
      setForm({ name: "", type: "checking", institution: "", balance: 0 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => {
    if (!window.confirm("Delete this account and all its transactions?")) return;
    await api.delete(`/accounts/${id}`);
    toast.success("Deleted");
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold">Accounts</h1>
          <p className="text-sm text-muted-foreground">Bank, cash, and investment accounts.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            data-testid="accounts-csv-btn"
            onClick={() => setCsvOpen(true)}
            disabled={accounts.length === 0}
            className="px-4 py-2.5 rounded-full border border-border font-medium flex items-center gap-2 hover:bg-foreground/5 disabled:opacity-50"
          >
            <Upload size={15} /> Import CSV
          </button>
          <button
            data-testid="add-account-btn"
            onClick={() => setOpen(true)}
            className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2 hover:scale-[1.02] active:scale-[0.98] transition"
          >
            <Plus size={16} /> Add account
          </button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">
          No accounts yet. Add your first one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((a) => {
            const t = TYPES.find((x) => x.v === a.type) || TYPES[0];
            const Icon = t.icon;
            const negative = a.type === "credit_card" || a.type === "loan";
            return (
              <div key={a.id} className="glass rounded-3xl p-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-foreground/8 flex items-center justify-center">
                      <Icon size={18} strokeWidth={1.5} />
                    </div>
                    <div>
                      <div className="font-semibold">{a.name}</div>
                      <div className="text-xs text-muted-foreground">{a.institution || t.l}</div>
                    </div>
                  </div>
                  <button onClick={() => del(a.id)} data-testid={`del-account-${a.id}`} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mt-5">
                  <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{negative ? "Balance owed" : "Balance"}</div>
                  <div className={`font-display text-2xl font-bold tabular ${negative ? "text-[#FF453A]" : ""}`}>
                    {formatEUR(a.balance)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="glass rounded-3xl p-7 w-full max-w-md space-y-4"
          >
            <h2 className="font-display text-2xl font-bold">New account</h2>
            <input
              data-testid="account-name-input"
              required placeholder="Account name (e.g. ABN AMRO Checking)"
              value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              placeholder="Institution"
              value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <select
              data-testid="account-type-select"
              value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
            <input
              data-testid="account-balance-input"
              type="number" step="0.01" placeholder="Starting balance (EUR)"
              value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-account-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Save</button>
            </div>
          </form>
        </div>
      )}

      <CSVImportModal open={csvOpen} onClose={() => setCsvOpen(false)} accounts={accounts} onDone={load} />
    </div>
  );
}

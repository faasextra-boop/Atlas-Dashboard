import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, apiErr } from "@/lib/format";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

export default function Recurring() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", amount: 0, category: "Bills", due_day: 1 });

  const load = async () => {
    const { data } = await api.get("/recurring");
    setItems(data.sort((a, b) => a.due_day - b.due_day));
  };
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.post("/recurring", { ...form, amount: parseFloat(form.amount), due_day: parseInt(form.due_day) });
      toast.success("Bill added");
      setOpen(false);
      setForm({ name: "", amount: 0, category: "Bills", due_day: 1 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => {
    await api.delete(`/recurring/${id}`);
    toast.success("Deleted"); load();
  };

  const total = items.reduce((s, b) => s + b.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Recurring Bills</h1>
          <p className="text-sm text-muted-foreground">Total monthly: <span className="font-semibold text-foreground tabular">{formatEUR(total)}</span></p>
        </div>
        <button data-testid="add-recurring-btn" onClick={() => setOpen(true)}
          className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2">
          <Plus size={16} /> Add bill
        </button>
      </div>

      {items.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">No recurring bills yet.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((b) => (
            <div key={b.id} className="glass rounded-3xl p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{b.name}</div>
                  <div className="text-xs text-muted-foreground">{b.category} • Day {b.due_day}</div>
                </div>
                <button onClick={() => del(b.id)} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="mt-4 font-display text-2xl font-bold tabular">{formatEUR(b.amount)}</div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-4">
            <h2 className="font-display text-2xl font-bold">New recurring bill</h2>
            <Field label="Name">
              <input placeholder="e.g. Rent, Spotify, Insurance"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                data-testid="rec-name-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Amount (€)">
              <input type="number" step="0.01" placeholder="e.g. 850.00" value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                data-testid="rec-amount-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Category">
              <input placeholder="e.g. Bills" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <Field label="Day of month due (1–28)">
              <input type="number" min={1} max={28} placeholder="e.g. 1" value={form.due_day}
                onChange={(e) => setForm({ ...form, due_day: e.target.value })}
                data-testid="rec-day-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-recurring-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Save</button>
            </div>
          </form>
        </div>
      )}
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

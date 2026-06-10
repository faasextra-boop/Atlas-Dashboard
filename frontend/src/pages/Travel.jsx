import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, formatDateNL, apiErr } from "@/lib/format";
import { toast } from "sonner";
import { Plus, Plane, Trash2 } from "lucide-react";

export default function Travel() {
  const [trips, setTrips] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ destination: "", start_date: "", end_date: "", budget: 500 });

  const load = async () => {
    const { data } = await api.get("/trips");
    setTrips(data);
  };
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.post("/trips", { ...form, budget: parseFloat(form.budget) || 0 });
      toast.success("Trip created");
      setOpen(false);
      setForm({ destination: "", start_date: "", end_date: "", budget: 500 });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => { await api.delete(`/trips/${id}`); load(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Travel</h1>
          <p className="text-sm text-muted-foreground">Plan trips and watch your travel budget.</p>
        </div>
        <button data-testid="add-trip-btn" onClick={() => setOpen(true)}
          className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2">
          <Plus size={16} /> New trip
        </button>
      </div>

      {trips.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">No trips planned. Where to next?</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {trips.map((t) => {
            const pct = t.budget > 0 ? Math.min(t.spent / t.budget, 1.2) : 0;
            const color = pct >= 1 ? "#FF453A" : pct >= 0.8 ? "#FF9F0A" : "#30D158";
            return (
              <div key={t.id} className="glass rounded-3xl p-6">
                <div className="flex justify-between items-start">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-foreground/8 flex items-center justify-center">
                      <Plane size={18} strokeWidth={1.5} />
                    </div>
                    <div>
                      <div className="font-display text-xl font-semibold">{t.destination}</div>
                      <div className="text-xs text-muted-foreground">{formatDateNL(t.start_date)} – {formatDateNL(t.end_date)}</div>
                    </div>
                  </div>
                  <button onClick={() => del(t.id)} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mt-5 flex justify-between text-sm">
                  <div>
                    <div className="text-xs text-muted-foreground">Spent</div>
                    <div className="font-semibold tabular">{formatEUR(t.spent || 0)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Budget</div>
                    <div className="font-semibold tabular">{formatEUR(t.budget)}</div>
                  </div>
                </div>
                <div className="mt-3 h-2 bg-foreground/8 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(pct, 1) * 100}%`, background: color }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-4">
            <h2 className="font-display text-2xl font-bold">New trip</h2>
            <Field label="Destination">
              <input placeholder="e.g. Lisbon, Portugal" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}
                data-testid="trip-destination-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start date">
                <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
              </Field>
              <Field label="End date">
                <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
              </Field>
            </div>
            <Field label="Budget (€)">
              <input type="number" step="0.01" placeholder="e.g. 1200"
                value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })}
                data-testid="trip-budget-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-trip-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Create</button>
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

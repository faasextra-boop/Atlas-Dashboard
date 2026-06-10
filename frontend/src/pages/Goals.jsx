import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, apiErr } from "@/lib/format";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

export default function Goals() {
  const [goals, setGoals] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", target_amount: 1000, current_amount: 0, target_date: "" });

  const load = async () => {
    const { data } = await api.get("/goals");
    setGoals(data);
  };
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api.post("/goals", {
        ...form,
        target_amount: parseFloat(form.target_amount),
        current_amount: parseFloat(form.current_amount),
        target_date: form.target_date || null,
      });
      toast.success("Goal created");
      setOpen(false);
      setForm({ name: "", target_amount: 1000, current_amount: 0, target_date: "" });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const update = async (g, current) => {
    try {
      await api.put(`/goals/${g.id}`, {
        name: g.name, target_amount: g.target_amount,
        current_amount: current, target_date: g.target_date || null,
      });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => { await api.delete(`/goals/${id}`); load(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Savings Goals</h1>
          <p className="text-sm text-muted-foreground">Track what you&apos;re saving toward.</p>
        </div>
        <button data-testid="add-goal-btn" onClick={() => setOpen(true)}
          className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2">
          <Plus size={16} /> Add goal
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center text-muted-foreground">No goals yet — create your first.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {goals.map((g) => {
            const pct = g.target_amount > 0 ? Math.min(g.current_amount / g.target_amount, 1) : 0;
            const remaining = Math.max(g.target_amount - g.current_amount, 0);
            return (
              <div key={g.id} className="glass rounded-3xl p-6">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-display text-xl font-semibold">{g.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatEUR(g.current_amount)} of {formatEUR(g.target_amount)}
                    </div>
                  </div>
                  <button onClick={() => del(g.id)} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mt-5 h-3 bg-foreground/8 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0A84FF] to-[#30D158] rounded-full transition-all"
                    style={{ width: `${pct * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs mt-2 text-muted-foreground">
                  <span>{(pct * 100).toFixed(0)}% complete</span>
                  <span>{formatEUR(remaining)} to go</span>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <input
                    type="number" step="0.01" placeholder="Add to goal"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const add = parseFloat(e.target.value);
                        if (!Number.isNaN(add)) { update(g, g.current_amount + add); e.target.value = ""; }
                      }
                    }}
                    className="flex-1 px-3 py-1.5 rounded-full bg-secondary/40 border border-border text-sm"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-4">
            <h2 className="font-display text-2xl font-bold">New goal</h2>
            <Field label="Goal name">
              <input placeholder="e.g. Emergency Fund" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                data-testid="goal-name-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Target amount (€)">
              <input type="number" step="0.01" placeholder="e.g. 5000"
                value={form.target_amount} onChange={(e) => setForm({ ...form, target_amount: e.target.value })}
                data-testid="goal-target-input"
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
            </Field>
            <Field label="Already saved (€)">
              <input type="number" step="0.01" placeholder="0"
                value={form.current_amount} onChange={(e) => setForm({ ...form, current_amount: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <Field label="Target date (optional)">
              <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })}
                className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
              <button data-testid="save-goal-btn" type="submit" className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium">Create</button>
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

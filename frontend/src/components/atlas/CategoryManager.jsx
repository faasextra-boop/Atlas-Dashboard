import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";
import { Plus, Trash2, Save, Tag } from "lucide-react";

const COLORS = ["#0A84FF", "#30D158", "#FF453A", "#FF9F0A", "#BF5AF2", "#FF6482", "#64D2FF", "#FFD60A", "#5E5CE6", "#FF375F", "#32D74B"];
const ICONS = ["home","shield","smartphone","shopping-cart","utensils","coffee","train","car","film","shopping-bag","repeat","plane","heart","book","briefcase","laptop","trending-up","tag","gift","music"];

export default function CategoryManager() {
  const [cats, setCats] = useState([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", kind: "expense", color: COLORS[0], icon: ICONS[0] });
  const [edits, setEdits] = useState({});

  const load = async () => {
    const { data } = await api.get("/categories");
    setCats(data);
  };
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      await api.post("/categories", form);
      toast.success("Category added");
      setCreating(false);
      setForm({ name: "", kind: "expense", color: COLORS[0], icon: ICONS[0] });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const update = async (c) => {
    const e = edits[c.id];
    if (!e) return;
    try {
      await api.put(`/categories/${c.id}`, { ...c, ...e });
      toast.success("Saved");
      setEdits((p) => { const n = { ...p }; delete n[c.id]; return n; });
      load();
    } catch (err) { toast.error(apiErr(err)); }
  };

  const del = async (id) => {
    if (!window.confirm("Delete this category?")) return;
    await api.delete(`/categories/${id}`);
    load();
  };

  const grouped = { expense: cats.filter(c => c.kind === "expense"), income: cats.filter(c => c.kind === "income") };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold flex items-center gap-2"><Tag size={20} /> Categories</h2>
          <p className="text-sm text-muted-foreground">Personalize labels, colors and icons.</p>
        </div>
        <button data-testid="add-category-btn" onClick={() => setCreating(true)}
          className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-2">
          <Plus size={14} /> New
        </button>
      </div>

      {creating && (
        <form onSubmit={create} className="glass rounded-2xl p-4 space-y-3">
          <input data-testid="new-cat-name" placeholder="Category name" required
            value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg bg-secondary/40 border border-border text-sm" />
          <div className="flex gap-2">
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}
              className="px-3 py-2 rounded-lg bg-secondary/40 border border-border text-sm">
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
            <div className="flex flex-wrap gap-1.5">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setForm({ ...form, color: c })}
                  className={`w-7 h-7 rounded-full ring-offset-2 transition ${form.color === c ? "ring-2 ring-foreground" : ""}`}
                  style={{ background: c }} />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="px-4 py-2 rounded-full text-sm hover:bg-foreground/5">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-full bg-foreground text-background text-sm font-medium">Add</button>
          </div>
        </form>
      )}

      {["expense", "income"].map((k) => (
        <div key={k}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-2">{k === "expense" ? "Expenses" : "Income"}</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {grouped[k].map((c) => {
              const e = edits[c.id] || {};
              const dirty = Object.keys(e).length > 0;
              return (
                <div key={c.id} className="glass rounded-xl p-3 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: e.color || c.color }} />
                  <input
                    value={e.name ?? c.name}
                    onChange={(ev) => setEdits({ ...edits, [c.id]: { ...e, name: ev.target.value } })}
                    className="flex-1 bg-transparent text-sm border-none focus:outline-none"
                  />
                  <div className="flex gap-1">
                    {COLORS.slice(0, 6).map((col) => (
                      <button key={col} onClick={() => setEdits({ ...edits, [c.id]: { ...e, color: col } })}
                        className={`w-4 h-4 rounded-full ${((e.color || c.color) === col) ? "ring-2 ring-foreground ring-offset-1" : ""}`}
                        style={{ background: col }} />
                    ))}
                  </div>
                  {dirty && (
                    <button onClick={() => update(c)} className="p-1.5 text-foreground" title="Save">
                      <Save size={14} />
                    </button>
                  )}
                  <button onClick={() => del(c.id)} className="p-1.5 text-muted-foreground hover:text-[#FF453A]">
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

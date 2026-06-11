import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { formatEUR, apiErr } from "@/lib/format";
import { toast } from "sonner";
import {
  Plus, Trash2, ChevronLeft, ChevronRight, List, Calendar as CalIcon, CalendarPlus,
} from "lucide-react";

const MONTHS_NL = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAYS_NL = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];
const BILL_COLORS = ["#0A84FF", "#30D158", "#FF9F0A", "#BF5AF2", "#FF453A", "#64D2FF", "#FFD60A", "#5856D6"];

export default function Recurring() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", amount: 0, category: "Bills", due_day: 1 });
  const [view, setView] = useState("list"); // 'list' | 'calendar'
  const [month, setMonth] = useState(() => new Date());
  const [calStatus, setCalStatus] = useState(null);
  const [syncing, setSyncing] = useState(null);

  const load = async () => {
    const { data } = await api.get("/recurring");
    setItems(data.sort((a, b) => a.due_day - b.due_day));
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    api.get("/calendar/status").then((r) => setCalStatus(r.data)).catch(() => setCalStatus({ connected: false }));
  }, []);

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

  const colorFor = (id) => {
    const idx = items.findIndex((x) => x.id === id);
    return BILL_COLORS[idx % BILL_COLORS.length];
  };

  // ------- Calendar grid -------
  const grid = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday-first
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month]);

  const billsByDay = useMemo(() => {
    const m = {};
    for (const b of items) {
      const day = Math.min(Math.max(b.due_day || 1, 1), 28);
      (m[day] = m[day] || []).push(b);
    }
    return m;
  }, [items]);

  const todayObj = new Date();
  const isThisMonth = todayObj.getFullYear() === month.getFullYear() && todayObj.getMonth() === month.getMonth();

  const monthlyTotal = useMemo(() => items.reduce((s, b) => s + b.amount, 0), [items]);

  // ------- Google Calendar sync -------
  const syncOne = async (bill) => {
    if (!calStatus?.connected) {
      toast.error("Connect Google Calendar on the Plan page first");
      return;
    }
    setSyncing(bill.id);
    try {
      const y = month.getFullYear();
      const m = month.getMonth();
      const day = Math.min(Math.max(bill.due_day || 1, 1), 28);
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      await api.post("/calendar/events", {
        title: `${bill.name} — €${bill.amount.toFixed(2)}`,
        description: `Recurring ${bill.category} bill from Atlas Finance`,
        all_day: true,
        start: iso,
        end: iso,
        calendar_id: "primary",
      });
      toast.success(`Added "${bill.name}" to Google Calendar for ${iso}`);
    } catch (err) {
      toast.error(apiErr(err));
    } finally { setSyncing(null); }
  };

  const syncAll = async () => {
    if (!calStatus?.connected) {
      toast.error("Connect Google Calendar on the Plan page first");
      return;
    }
    if (!items.length) return;
    if (!window.confirm(`Add ${items.length} bill events to your primary Google Calendar for ${MONTHS_NL[month.getMonth()]} ${month.getFullYear()}?`)) return;
    setSyncing("all");
    let ok = 0;
    for (const b of items) {
      try {
        const y = month.getFullYear();
        const mm = month.getMonth();
        const day = Math.min(Math.max(b.due_day || 1, 1), 28);
        const iso = `${y}-${String(mm + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        // eslint-disable-next-line no-await-in-loop
        await api.post("/calendar/events", {
          title: `${b.name} — €${b.amount.toFixed(2)}`,
          description: `Recurring ${b.category} bill from Atlas Finance`,
          all_day: true,
          start: iso, end: iso, calendar_id: "primary",
        });
        ok += 1;
      } catch { /* keep going */ }
    }
    setSyncing(null);
    toast.success(`Synced ${ok}/${items.length} bills to Google Calendar`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Recurring Bills</h1>
          <p className="text-sm text-muted-foreground">
            Total monthly: <span className="font-semibold text-foreground tabular">{formatEUR(total)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex gap-1 p-1 glass rounded-full">
            <button
              data-testid="rec-view-list"
              onClick={() => setView("list")}
              className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition ${view === "list" ? "bg-foreground text-background" : "hover:bg-foreground/5"}`}
            ><List size={12} /> List</button>
            <button
              data-testid="rec-view-calendar"
              onClick={() => setView("calendar")}
              className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition ${view === "calendar" ? "bg-foreground text-background" : "hover:bg-foreground/5"}`}
            ><CalIcon size={12} /> Calendar</button>
          </div>
          <button data-testid="add-recurring-btn" onClick={() => setOpen(true)}
            className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2">
            <Plus size={16} /> Add bill
          </button>
        </div>
      </div>

      {view === "list" && (
        items.length === 0 ? (
          <div className="glass rounded-3xl p-10 text-center text-muted-foreground">No recurring bills yet.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((b) => (
              <div key={b.id} className="glass rounded-3xl p-5 relative">
                <span className="absolute left-0 top-5 bottom-5 w-1 rounded-r-full" style={{ background: colorFor(b.id) }} />
                <div className="flex items-start justify-between pl-2">
                  <div>
                    <div className="font-semibold">{b.name}</div>
                    <div className="text-xs text-muted-foreground">{b.category} • Day {b.due_day}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => syncOne(b)}
                      disabled={!calStatus?.connected || syncing === b.id}
                      data-testid={`sync-bill-${b.id}`}
                      title={calStatus?.connected ? "Add to Google Calendar" : "Connect Google Calendar on the Plan page first"}
                      className="p-1.5 text-muted-foreground hover:text-[#0A84FF] disabled:opacity-30"
                    >
                      <CalendarPlus size={15} />
                    </button>
                    <button onClick={() => del(b.id)} className="p-1.5 text-muted-foreground hover:text-[#FF453A]" data-testid={`del-bill-${b.id}`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <div className="mt-4 font-display text-2xl font-bold tabular pl-2">{formatEUR(b.amount)}</div>
              </div>
            ))}
          </div>
        )
      )}

      {view === "calendar" && (
        <div className="glass rounded-3xl p-5">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <h2 className="font-display text-xl font-semibold">
              {MONTHS_NL[month.getMonth()].replace(/^./, (c) => c.toUpperCase())} {month.getFullYear()}
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                data-testid="sync-all-bills-btn"
                onClick={syncAll}
                disabled={!calStatus?.connected || !items.length || syncing === "all"}
                className="px-3 py-1.5 rounded-full text-xs font-medium border border-border hover:bg-foreground/5 flex items-center gap-1.5 disabled:opacity-50"
                title={calStatus?.connected ? "Add this month's bills to Google Calendar" : "Connect Google Calendar on the Plan page first"}
              >
                <CalendarPlus size={12} /> {syncing === "all" ? "Syncing…" : "Sync month to Google"}
              </button>
              <div className="flex items-center gap-1 glass rounded-full p-1">
                <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                  data-testid="rec-prev-month"
                  className="w-8 h-8 rounded-full hover:bg-foreground/5 flex items-center justify-center"><ChevronLeft size={16} /></button>
                <button onClick={() => setMonth(new Date())} className="px-3 py-1 text-xs rounded-full hover:bg-foreground/5">Today</button>
                <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                  data-testid="rec-next-month"
                  className="w-8 h-8 rounded-full hover:bg-foreground/5 flex items-center justify-center"><ChevronRight size={16} /></button>
              </div>
            </div>
          </div>

          {/* Legend */}
          {items.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-3 pb-3 border-b border-border/40">
              {items.map((b) => (
                <span key={b.id} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-border bg-foreground/5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: colorFor(b.id) }} />
                  <span className="max-w-[140px] truncate">{b.name}</span>
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-7 gap-1 mb-1">
            {DAYS_NL.map((d) => (
              <div key={d} className="text-[10px] uppercase tracking-[0.15em] text-muted-foreground text-center py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((d, i) => {
              if (!d) return <div key={`empty-${i}`} className="aspect-square" />;
              const dayBills = billsByDay[d] || [];
              const isToday = isThisMonth && d === todayObj.getDate();
              const sum = dayBills.reduce((s, b) => s + b.amount, 0);
              return (
                <div
                  key={d}
                  data-testid={`rec-cal-day-${d}`}
                  className={`aspect-square p-1.5 rounded-xl border text-left transition relative overflow-hidden ${
                    isToday ? "border-[#0A84FF] bg-[#0A84FF]/5" : "border-border/40"
                  }`}
                >
                  <div className="flex justify-between items-baseline">
                    <div className={`text-xs font-medium ${isToday ? "text-[#0A84FF]" : ""}`}>{d}</div>
                    {sum > 0 && (
                      <div className="text-[9px] tabular text-muted-foreground">€{sum.toFixed(0)}</div>
                    )}
                  </div>
                  <div className="space-y-0.5 mt-0.5">
                    {dayBills.slice(0, 2).map((b) => (
                      <div key={b.id}
                        className="text-[10px] truncate px-1 py-0.5 rounded text-white"
                        style={{ background: colorFor(b.id) }}
                        title={`${b.name} — €${b.amount.toFixed(2)}`}>
                        {b.name}
                      </div>
                    ))}
                    {dayBills.length > 2 && (
                      <div className="text-[9px] text-muted-foreground">+{dayBills.length - 2} more</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="text-xs text-muted-foreground mt-4 text-center">
            Total this month: <span className="text-foreground font-semibold tabular">{formatEUR(monthlyTotal)}</span>
            {!calStatus?.connected && (
              <> · <span className="opacity-70">Connect Google Calendar on the Plan page to sync these bills.</span></>
            )}
          </div>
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

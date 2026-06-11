import { useEffect, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "@/lib/api";
import { apiErr } from "@/lib/format";
import { toast } from "sonner";
import {
  ChevronLeft, ChevronRight, Plus, Trash2, X, Calendar as CalIcon,
  CheckCircle2, Circle, ExternalLink, LogIn,
} from "lucide-react";

const GOOGLE_COLORS = {
  "1": "#a4bdfc", "2": "#7ae7bf", "3": "#dbadff", "4": "#ff887c",
  "5": "#fbd75b", "6": "#ffb878", "7": "#46d6db", "8": "#e1e1e1",
  "9": "#5484ed", "10": "#51b749", "11": "#dc2127",
};
const DEFAULT_EVENT_COLOR = "#0A84FF";

function colorOf(ev, calendarMap) {
  // Priority: event's own colorId override → calendar's color from list → default
  if (ev.colorId && GOOGLE_COLORS[ev.colorId]) return GOOGLE_COLORS[ev.colorId];
  if (ev._calendarColor) return ev._calendarColor;
  if (ev._calendarId && calendarMap?.[ev._calendarId]) return calendarMap[ev._calendarId];
  return DEFAULT_EVENT_COLOR;
}

const MONTHS_NL = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAYS_NL = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];

const TODO_KEY = "atlas-todos-v1";

export default function Plan() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [month, setMonth] = useState(() => new Date());
  const [events, setEvents] = useState([]);
  const [calendars, setCalendars] = useState([]);
  const [hiddenCals, setHiddenCals] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("atlas-hidden-cals") || "[]")); }
    catch { return new Set(); }
  });
  const [connected, setConnected] = useState(false);
  const [googleEmail, setGoogleEmail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editEvent, setEditEvent] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [todos, setTodos] = useState(() => {
    try { return JSON.parse(localStorage.getItem(TODO_KEY) || "[]"); }
    catch { return []; }
  });
  const [todoInput, setTodoInput] = useState("");

  // Handle OAuth return
  useEffect(() => {
    const g = searchParams.get("google");
    if (g === "ok") { toast.success("Google Calendar connected"); setSearchParams({}); }
    else if (g) { toast.error(`Google connection failed (${g})`); setSearchParams({}); }
  }, [searchParams, setSearchParams]);

  useEffect(() => { localStorage.setItem(TODO_KEY, JSON.stringify(todos)); }, [todos]);

  useEffect(() => {
    localStorage.setItem("atlas-hidden-cals", JSON.stringify([...hiddenCals]));
  }, [hiddenCals]);

  useEffect(() => {
    api.get("/calendar/status").then((r) => {
      setConnected(r.data.connected);
      setGoogleEmail(r.data.email);
      if (r.data.connected) {
        api.get("/calendar/list").then((c) => setCalendars(c.data)).catch(() => {});
        loadEvents();
      }
    }).catch(() => {});
    // eslint-disable-next-line
  }, []);

  useEffect(() => { if (connected) loadEvents(); /* eslint-disable-next-line */ }, [month, connected]);

  const loadEvents = async () => {
    setLoading(true);
    try {
      const start = new Date(month.getFullYear(), month.getMonth(), 1).toISOString();
      const end = new Date(month.getFullYear(), month.getMonth() + 1, 7).toISOString();
      const { data } = await api.get(`/calendar/events?time_min=${encodeURIComponent(start)}&time_max=${encodeURIComponent(end)}`);
      setEvents(data);
    } catch (err) { toast.error(apiErr(err)); }
    finally { setLoading(false); }
  };

  const connect = async () => {
    try {
      const { data } = await api.get("/calendar/auth/start");
      window.location.href = data.authorization_url;
    } catch (err) { toast.error(apiErr(err)); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect Google Calendar?")) return;
    await api.post("/calendar/disconnect");
    setConnected(false); setEvents([]); setGoogleEmail(null);
    toast.success("Disconnected");
  };

  // Calendar grid math
  const grid = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    // Monday = 0
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month]);

  const eventsByDay = useMemo(() => {
    const map = {};
    for (const ev of events) {
      if (hiddenCals.has(ev._calendarId)) continue;
      const d = ev.start?.dateTime || ev.start?.date;
      if (!d) continue;
      const key = d.slice(0, 10);
      (map[key] = map[key] || []).push(ev);
    }
    return map;
  }, [events, hiddenCals]);

  const toggleCal = (id) => {
    setHiddenCals((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const calendarColorMap = useMemo(() => {
    const m = {};
    for (const c of calendars) m[c.id] = c.background_color;
    return m;
  }, [calendars]);

  const todayKey = new Date().toISOString().slice(0, 10);

  // Todos
  const addTodo = (e) => {
    e.preventDefault();
    const txt = todoInput.trim();
    if (!txt) return;
    setTodos((t) => [{ id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: txt, done: false }, ...t]);
    setTodoInput("");
  };
  const toggleTodo = (id) => setTodos((t) => t.map((x) => x.id === id ? { ...x, done: !x.done } : x));
  const delTodo = (id) => setTodos((t) => t.filter((x) => x.id !== id));
  const clearDone = () => setTodos((t) => t.filter((x) => !x.done));
  const doneCount = todos.filter((t) => t.done).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Plan</h1>
          <p className="text-sm text-muted-foreground">Calendar & to-do list — synced with your Google Calendar.</p>
        </div>
        {connected ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="px-3 py-1.5 rounded-full bg-[#30D158]/10 text-[#30D158] font-medium">
              ✓ {googleEmail || "Connected"}
            </span>
            <button onClick={disconnect} data-testid="disconnect-google-btn"
              className="px-3 py-1.5 rounded-full text-xs text-muted-foreground hover:bg-foreground/5">
              Disconnect
            </button>
          </div>
        ) : (
          <button onClick={connect} data-testid="connect-google-btn"
            className="px-4 py-2.5 rounded-full bg-foreground text-background font-medium flex items-center gap-2">
            <LogIn size={15} /> Connect Google Calendar
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Calendar */}
        <div className="glass rounded-3xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl font-semibold">
              {MONTHS_NL[month.getMonth()].replace(/^./, c => c.toUpperCase())} {month.getFullYear()}
            </h2>
            <div className="flex items-center gap-1 glass rounded-full p-1">
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                data-testid="cal-prev-month"
                className="w-8 h-8 rounded-full hover:bg-foreground/5 flex items-center justify-center"><ChevronLeft size={16} /></button>
              <button onClick={() => setMonth(new Date())} className="px-3 py-1 text-xs rounded-full hover:bg-foreground/5">Today</button>
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                data-testid="cal-next-month"
                className="w-8 h-8 rounded-full hover:bg-foreground/5 flex items-center justify-center"><ChevronRight size={16} /></button>
            </div>
          </div>

          {!connected ? (
            <div className="text-center py-16 text-sm text-muted-foreground">
              <CalIcon size={32} className="mx-auto mb-3 opacity-50" />
              Connect Google Calendar to view and edit events here.
            </div>
          ) : (
            <>
              {calendars.length > 0 && (
                <div className="flex gap-1.5 flex-wrap mb-3 pb-3 border-b border-border/40">
                  {calendars.map((c) => {
                    const hidden = hiddenCals.has(c.id);
                    return (
                      <button
                        key={c.id}
                        onClick={() => toggleCal(c.id)}
                        data-testid={`cal-toggle-${c.id}`}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition ${
                          hidden ? "opacity-40 border-border" : "border-foreground/20 bg-foreground/5"
                        }`}
                        title={hidden ? "Click to show" : "Click to hide"}
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.background_color }} />
                        <span className="max-w-[140px] truncate">{c.summary}</span>
                      </button>
                    );
                  })}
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
                  const key = d.toISOString().slice(0, 10);
                  const dayEvents = eventsByDay[key] || [];
                  const isToday = key === todayKey;
                  return (
                    <button
                      key={key}
                      onClick={() => { setSelectedDay(d); setEditEvent({ start: key + "T09:00", end: key + "T10:00", title: "", all_day: false }); }}
                      data-testid={`cal-day-${key}`}
                      className={`aspect-square p-1.5 rounded-xl border text-left transition relative overflow-hidden ${
                        isToday ? "border-[#0A84FF] bg-[#0A84FF]/5" : "border-border/40 hover:bg-foreground/5"
                      }`}
                    >
                      <div className={`text-xs font-medium ${isToday ? "text-[#0A84FF]" : ""}`}>{d.getDate()}</div>
                      <div className="space-y-0.5 mt-0.5">
                        {dayEvents.slice(0, 2).map((ev) => {
                          const bg = colorOf(ev, calendarColorMap);
                          return (
                            <div
                              key={ev.id}
                              onClick={(e) => { e.stopPropagation(); setEditEvent(parseEvent(ev)); }}
                              data-testid={`cal-event-${ev.id}`}
                              className="text-[10px] truncate px-1 py-0.5 rounded text-white"
                              style={{ backgroundColor: bg }}
                              title={ev.summary || "(no title)"}
                            >
                              {ev.summary || "(no title)"}
                            </div>
                          );
                        })}
                        {dayEvents.length > 2 && (
                          <div className="text-[9px] text-muted-foreground">+{dayEvents.length - 2} more</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              {loading && <div className="text-xs text-muted-foreground mt-2 text-center">Loading events…</div>}
              <div className="text-xs text-muted-foreground mt-3 text-center">Click any day to add an event · Click an event to edit</div>
            </>
          )}
        </div>

        {/* Todos */}
        <div className="glass rounded-3xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-xl font-semibold">To-do</h2>
            <div className="text-xs text-muted-foreground">
              {todos.length - doneCount} open · {doneCount} done
              {doneCount > 0 && (
                <button onClick={clearDone} className="ml-2 underline hover:text-foreground" data-testid="clear-done-btn">Clear done</button>
              )}
            </div>
          </div>
          <form onSubmit={addTodo} className="flex gap-2 mb-3">
            <input
              value={todoInput} onChange={(e) => setTodoInput(e.target.value)}
              placeholder="Add a task…"
              data-testid="todo-input"
              className="flex-1 px-4 py-2.5 rounded-full bg-secondary/40 border border-border text-sm"
            />
            <button type="submit" data-testid="add-todo-btn"
              className="px-3 py-2.5 rounded-full bg-foreground text-background text-sm font-medium flex items-center gap-1"
              disabled={!todoInput.trim()}>
              <Plus size={14} />
            </button>
          </form>
          {todos.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">Nothing on the list — add your first task above.</div>
          ) : (
            <ul className="space-y-1 max-h-[480px] overflow-y-auto scrollbar-hidden">
              {todos.map((t) => (
                <li key={t.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-foreground/5 group">
                  <button onClick={() => toggleTodo(t.id)} data-testid={`toggle-todo-${t.id}`} className="shrink-0">
                    {t.done
                      ? <CheckCircle2 size={18} className="text-[#30D158]" />
                      : <Circle size={18} className="text-muted-foreground" />}
                  </button>
                  <span className={`flex-1 text-sm ${t.done ? "line-through text-muted-foreground" : ""}`}>{t.text}</span>
                  <button onClick={() => delTodo(t.id)} className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-[#FF453A]">
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="text-[10px] text-muted-foreground mt-3 text-center">Tasks saved locally on this device.</div>
        </div>
      </div>

      {editEvent && (
        <EventModal
          ev={editEvent}
          calendars={calendars}
          onClose={() => setEditEvent(null)}
          onSaved={() => { setEditEvent(null); loadEvents(); }}
        />
      )}
    </div>
  );
}

function parseEvent(ev) {
  const isAllDay = !!ev.start?.date;
  return {
    id: ev.id,
    title: ev.summary || "",
    description: ev.description || "",
    start: isAllDay ? ev.start.date : ev.start.dateTime,
    end: isAllDay ? ev.end.date : ev.end.dateTime,
    all_day: isAllDay,
    color_id: ev.colorId || null,
    calendar_id: ev._calendarId || "primary",
    calendar_summary: ev._calendarSummary || "",
  };
}

function EventModal({ ev, calendars, onClose, onSaved }) {
  const writableCals = (calendars || []).filter((c) => ["owner", "writer"].includes(c.access_role));
  const [form, setForm] = useState({
    title: ev.title || "",
    description: ev.description || "",
    all_day: !!ev.all_day,
    start: toLocalInput(ev.start, ev.all_day),
    end: toLocalInput(ev.end || ev.start, ev.all_day),
    color_id: ev.color_id || null,
    calendar_id: ev.calendar_id || (writableCals.find((c) => c.primary)?.id) || writableCals[0]?.id || "primary",
  });
  const [busy, setBusy] = useState(false);
  const isEdit = !!ev.id;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        title: form.title,
        description: form.description,
        all_day: form.all_day,
        start: form.all_day ? form.start.slice(0, 10) : new Date(form.start).toISOString(),
        end: form.all_day ? form.end.slice(0, 10) : new Date(form.end).toISOString(),
        color_id: form.color_id || null,
        calendar_id: form.calendar_id || "primary",
      };
      if (isEdit) {
        await api.put(`/calendar/events/${ev.id}`, body);
        toast.success("Event updated in Google Calendar");
      } else {
        await api.post("/calendar/events", body);
        toast.success("Event added to Google Calendar");
      }
      onSaved();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  const del = async () => {
    if (!window.confirm("Delete this event from Google Calendar?")) return;
    setBusy(true);
    try {
      await api.delete(`/calendar/events/${ev.id}?calendar_id=${encodeURIComponent(ev.calendar_id || "primary")}`);
      toast.success("Event deleted");
      onSaved();
    } catch (err) { toast.error(apiErr(err)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">{isEdit ? "Edit event" : "New event"}</h2>
          <button type="button" onClick={onClose}><X size={16} /></button>
        </div>
        <Field label="Title">
          <input data-testid="event-title-input" required autoFocus placeholder="e.g. Tax meeting"
            value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" />
        </Field>
        {writableCals.length > 1 && (
          <Field label="Calendar">
            <select value={form.calendar_id}
              onChange={(e) => setForm({ ...form, calendar_id: e.target.value })}
              data-testid="event-calendar-select"
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border">
              {writableCals.map((c) => (
                <option key={c.id} value={c.id}>{c.summary}{c.primary ? " (primary)" : ""}</option>
              ))}
            </select>
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.all_day} onChange={(e) => setForm({ ...form, all_day: e.target.checked })} />
          All-day event
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start">
            <input data-testid="event-start-input" type={form.all_day ? "date" : "datetime-local"}
              value={form.all_day ? form.start.slice(0, 10) : form.start}
              onChange={(e) => setForm({ ...form, start: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
          </Field>
          <Field label="End">
            <input data-testid="event-end-input" type={form.all_day ? "date" : "datetime-local"}
              value={form.all_day ? form.end.slice(0, 10) : form.end}
              onChange={(e) => setForm({ ...form, end: e.target.value })}
              className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border" required />
          </Field>
        </div>
        <Field label="Description (optional)">
          <textarea value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3} className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border resize-none" />
        </Field>
        <Field label="Color">
          <div className="flex gap-1.5 flex-wrap">
            <button type="button" onClick={() => setForm({ ...form, color_id: null })}
              className={`w-7 h-7 rounded-full ring-offset-2 transition ${!form.color_id ? "ring-2 ring-foreground" : ""}`}
              style={{ background: DEFAULT_EVENT_COLOR }} title="Default" />
            {Object.entries(GOOGLE_COLORS).map(([id, col]) => (
              <button key={id} type="button" onClick={() => setForm({ ...form, color_id: id })}
                data-testid={`event-color-${id}`}
                className={`w-7 h-7 rounded-full ring-offset-2 transition ${form.color_id === id ? "ring-2 ring-foreground" : ""}`}
                style={{ background: col }} title={`Color ${id}`} />
            ))}
          </div>
        </Field>
        <div className="flex justify-between gap-2 pt-2">
          {isEdit ? (
            <button type="button" onClick={del} disabled={busy}
              className="px-4 py-2.5 rounded-full text-sm text-[#FF453A] hover:bg-[#FF453A]/10 flex items-center gap-1.5">
              <Trash2 size={14} /> Delete
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
            <button data-testid="save-event-btn" type="submit" disabled={busy || !form.title.trim()}
              className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium disabled:opacity-50">
              {busy ? "Saving…" : isEdit ? "Save" : "Add to Google"}
            </button>
          </div>
        </div>
        <div className="text-xs text-muted-foreground flex items-center gap-1">
          <ExternalLink size={11} /> Syncs immediately with your Google Calendar
        </div>
      </form>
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

function toLocalInput(iso, isAllDay) {
  if (!iso) return "";
  if (isAllDay) return iso.slice(0, 10);
  // datetime-local expects "YYYY-MM-DDTHH:mm" in local time
  if (iso.length === 16 && iso[10] === "T") return iso; // already local
  try {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch { return ""; }
}

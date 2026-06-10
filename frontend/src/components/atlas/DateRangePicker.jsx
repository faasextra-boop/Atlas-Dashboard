import { useState } from "react";
import { Calendar } from "lucide-react";

const PRESETS = [
  { l: "7d", days: 7 },
  { l: "30d", days: 30 },
  { l: "90d", days: 90 },
  { l: "YTD", ytd: true },
  { l: "1y", days: 365 },
  { l: "All", days: 365 * 10 },
];

export function isoToday() { return new Date().toISOString().slice(0, 10); }
export function isoDaysAgo(d) {
  const x = new Date();
  x.setDate(x.getDate() - d);
  return x.toISOString().slice(0, 10);
}
export function isoYearStart() {
  const x = new Date(); x.setMonth(0); x.setDate(1);
  return x.toISOString().slice(0, 10);
}

export default function DateRangePicker({ value, onChange, presets = PRESETS, compact = false, testid = "range" }) {
  const [open, setOpen] = useState(false);
  const apply = (p) => {
    const to = isoToday();
    const from = p.ytd ? isoYearStart() : isoDaysAgo(p.days);
    onChange({ from, to });
  };

  const fmt = (d) => d ? new Date(d).toLocaleDateString("nl-NL", { day: "2-digit", month: "short" }) : "—";

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className={`flex gap-1 p-1 bg-foreground/5 rounded-full`}>
        {presets.map((p) => (
          <button
            key={p.l} onClick={() => apply(p)}
            data-testid={`${testid}-${p.l}`}
            className="px-2.5 py-1 rounded-full text-xs font-medium hover:bg-foreground/10 transition"
          >
            {p.l}
          </button>
        ))}
      </div>
      <button
        onClick={() => setOpen((v) => !v)}
        data-testid={`${testid}-custom-btn`}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border text-xs hover:bg-foreground/5"
      >
        <Calendar size={12} />
        {value?.from ? `${fmt(value.from)} → ${fmt(value.to || "today")}` : "Custom range"}
      </button>
      {open && (
        <div className="flex items-center gap-1.5 bg-foreground/5 rounded-full px-2 py-1">
          <input type="date" value={value?.from || ""}
            data-testid={`${testid}-from`}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            className="bg-transparent text-xs px-1 py-0.5 focus:outline-none" />
          <span className="text-xs">→</span>
          <input type="date" value={value?.to || ""}
            data-testid={`${testid}-to`}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
            className="bg-transparent text-xs px-1 py-0.5 focus:outline-none" />
        </div>
      )}
      {(value?.from || value?.to) && (
        <button onClick={() => onChange({ from: "", to: "" })}
          data-testid={`${testid}-clear`}
          className="text-xs text-muted-foreground hover:text-foreground">
          Clear
        </button>
      )}
    </div>
  );
}

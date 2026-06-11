import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Bell, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";

// Subtle in-app notifications — bell with tiny dot, glass popover.
// No toasts, no banners — quiet by design.

const REFRESH_MS = 60 * 1000;

export default function NotificationsBell() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);

  const load = async () => {
    try {
      const { data } = await api.get("/notifications");
      setItems(Array.isArray(data) ? data : []);
    } catch { /* silent */ }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onDoc = (e) => {
      if (wrap.current && !wrap.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const dismiss = async (id) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
    try { await api.post("/notifications/dismiss", { ids: [id] }); } catch { /* silent */ }
  };

  const dismissAll = async () => {
    const ids = items.map((x) => x.id);
    if (!ids.length) return;
    setItems([]);
    try { await api.post("/notifications/dismiss", { ids }); } catch { /* silent */ }
  };

  const count = items.length;
  const hasWarn = items.some((x) => x.severity === "warn");

  return (
    <div className="relative" ref={wrap}>
      <button
        data-testid="notifications-bell-btn"
        onClick={() => setOpen((v) => !v)}
        className="relative p-2.5 rounded-full hover:bg-foreground/5 transition"
        aria-label="Notifications"
      >
        <Bell size={18} />
        {count > 0 && (
          <span
            data-testid="notifications-dot"
            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
              hasWarn ? "bg-[#FF9F0A]" : "bg-[#0A84FF]"
            } ring-2 ring-background`}
          />
        )}
      </button>

      {open && (
        <div
          data-testid="notifications-popover"
          className="absolute right-0 mt-2 w-[340px] max-w-[92vw] glass rounded-2xl border border-border/60 shadow-2xl overflow-hidden z-50"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
            <div className="font-display font-semibold text-sm">Notifications</div>
            {count > 0 && (
              <button
                data-testid="notifications-clear-all"
                onClick={dismissAll}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                <CheckCheck size={13} /> Clear all
              </button>
            )}
          </div>
          {count === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              You&apos;re all caught up.
            </div>
          ) : (
            <ul className="max-h-[420px] overflow-y-auto scrollbar-hidden divide-y divide-border/40">
              {items.map((n) => (
                <li
                  key={n.id}
                  data-testid={`notification-${n.id}`}
                  className="px-4 py-3 hover:bg-foreground/5 transition group"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                        n.severity === "warn" ? "bg-[#FF9F0A]" : "bg-[#0A84FF]"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={n.link || "/dashboard"}
                        onClick={() => setOpen(false)}
                        className="text-sm font-medium block truncate hover:underline"
                      >
                        {n.title}
                      </Link>
                      <div className="text-xs text-muted-foreground truncate">{n.body}</div>
                    </div>
                    <button
                      onClick={() => dismiss(n.id)}
                      data-testid={`dismiss-${n.id}`}
                      className="text-[10px] text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

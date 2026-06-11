import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { formatCurrency, formatCurrencyShort } from "@/lib/format";
import { useAuth } from "@/contexts/AuthContext";

const PrefsContext = createContext(null);

const DEFAULTS = {
  primary_currency: "EUR",
  dashboard_widgets: ["net_worth", "allocation", "monthly_spending", "runway", "upcoming_bills", "spending_by_category"],
  dashboard_layout: [],
  large_txn_threshold: 250,
  dismissed_notifications: [],
};

export const PrefsProvider = ({ children }) => {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!user) { setPrefs(DEFAULTS); setLoaded(true); return; }
    try {
      const { data } = await api.get("/preferences");
      setPrefs({ ...DEFAULTS, ...data });
    } catch (e) {
      console.warn("Could not load preferences:", e);
      setPrefs(DEFAULTS);
    } finally {
      setLoaded(true);
    }
  }, [user]);

  useEffect(() => { reload(); }, [reload]);

  const update = async (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      await api.put("/preferences", patch);
    } catch (e) {
      console.warn("Could not save preferences:", e);
    }
  };

  const currency = prefs.primary_currency || "EUR";
  const fmt = (n) => formatCurrency(n, currency);
  const fmtShort = (n) => formatCurrencyShort(n, currency);

  return (
    <PrefsContext.Provider value={{ prefs, loaded, update, currency, fmt, fmtShort }}>
      {children}
    </PrefsContext.Provider>
  );
};

export const usePrefs = () => useContext(PrefsContext);

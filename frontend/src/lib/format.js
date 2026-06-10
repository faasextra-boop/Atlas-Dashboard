const LOCALES = {
  EUR: "nl-NL", USD: "en-US", GBP: "en-GB", JPY: "ja-JP",
  CHF: "de-CH", CAD: "en-CA", AUD: "en-AU", SEK: "sv-SE",
  NOK: "nb-NO", DKK: "da-DK", PLN: "pl-PL", CZK: "cs-CZ",
  INR: "en-IN", BRL: "pt-BR", MXN: "es-MX", SGD: "en-SG",
  HKD: "en-HK", CNY: "zh-CN", KRW: "ko-KR",
};

export const SUPPORTED_CURRENCIES = Object.keys(LOCALES);

export const formatCurrency = (n, currency = "EUR") => {
  const locale = LOCALES[currency] || "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(n) || 0);
  } catch {
    return `${currency} ${(Number(n) || 0).toFixed(2)}`;
  }
};

export const formatCurrencyShort = (n, currency = "EUR") => {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sym = formatCurrency(0, currency).replace(/[\d.,\s-]/g, "").trim() || currency;
  if (abs >= 1_000_000) return `${sym}${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sym}${(v / 1_000).toFixed(1)}k`;
  return formatCurrency(v, currency);
};

// Legacy aliases — kept for compatibility, default EUR
export const formatEUR = (n) => formatCurrency(n, "EUR");
export const formatEURShort = (n) => formatCurrencyShort(n, "EUR");

export const formatDateNL = (iso) => {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("nl-NL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
};

export const formatPct = (n) => `${((Number(n) || 0) * 100).toFixed(1)}%`;

export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const apiErr = (e) => {
  const detail = e?.response?.data?.detail;
  if (!detail) return e?.message || "Something went wrong";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((x) => x?.msg || JSON.stringify(x)).join(", ");
  return JSON.stringify(detail);
};

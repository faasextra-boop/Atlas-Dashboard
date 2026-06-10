import { useState } from "react";
import Investments from "./Investments";
import CashFlow from "./CashFlow";
import { TrendingUp, BarChart3 } from "lucide-react";

const TABS = [
  { k: "investments", l: "Investments", icon: TrendingUp, C: Investments },
  { k: "cashflow", l: "Cash Flow", icon: BarChart3, C: CashFlow },
];

export default function Wealth() {
  const [tab, setTab] = useState("investments");
  const Active = TABS.find((t) => t.k === tab).C;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Wealth</h1>
        <p className="text-sm text-muted-foreground">Investments and cash flow.</p>
      </div>
      <div className="flex gap-1 p-1 glass rounded-full w-fit">
        {TABS.map(({ k, l, icon: Icon }) => (
          <button
            key={k} onClick={() => setTab(k)}
            data-testid={`wealth-tab-${k}`}
            className={`px-4 py-2 rounded-full text-sm font-medium flex items-center gap-2 transition ${
              tab === k ? "bg-foreground text-background" : "hover:bg-foreground/5"
            }`}
          >
            <Icon size={14} /> {l}
          </button>
        ))}
      </div>
      <div className="[&>div>div:first-child>h1]:hidden [&>div>div:first-child>p]:hidden">
        <Active />
      </div>
    </div>
  );
}

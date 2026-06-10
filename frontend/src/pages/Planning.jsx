import { useState } from "react";
import Budgets from "./Budgets";
import Recurring from "./Recurring";
import Goals from "./Goals";
import { Target, Repeat, PiggyBank } from "lucide-react";

const TABS = [
  { k: "budgets", l: "Budgets", icon: Target, C: Budgets },
  { k: "recurring", l: "Recurring", icon: Repeat, C: Recurring },
  { k: "goals", l: "Goals", icon: PiggyBank, C: Goals },
];

export default function Planning() {
  const [tab, setTab] = useState("budgets");
  const Active = TABS.find((t) => t.k === tab).C;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Planning</h1>
        <p className="text-sm text-muted-foreground">Budgets, recurring bills, and savings goals.</p>
      </div>
      <div className="flex gap-1 p-1 glass rounded-full w-fit">
        {TABS.map(({ k, l, icon: Icon }) => (
          <button
            key={k} onClick={() => setTab(k)}
            data-testid={`planning-tab-${k}`}
            className={`px-4 py-2 rounded-full text-sm font-medium flex items-center gap-2 transition ${
              tab === k ? "bg-foreground text-background" : "hover:bg-foreground/5"
            }`}
          >
            <Icon size={14} /> {l}
          </button>
        ))}
      </div>
      <div className="[&_h1]:hidden [&>div>div:first-child>p]:hidden [&>div>div:first-child]:!mb-0">
        <Active />
      </div>
    </div>
  );
}

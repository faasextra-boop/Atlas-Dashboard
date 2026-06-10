import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Upload, FileText, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { apiErr } from "@/lib/format";

export default function CSVImportModal({ open, onClose, accounts, onDone }) {
  const [accountId, setAccountId] = useState("");
  const [text, setText] = useState("");
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const fileRef = useRef(null);

  useEffect(() => {
    if (open && accounts?.[0]) setAccountId((id) => id || accounts[0].id);
  }, [open, accounts]);

  if (!open) return null;

  const onFile = async (file) => {
    if (!file) return;
    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = (e) => setText(e.target.result);
    reader.readAsText(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!accountId || !text.trim()) return;
    setBusy(true);
    try {
      const { data } = await api.post("/transactions/import-csv", {
        account_id: accountId, csv_text: text, auto_categorize: auto,
      });
      toast.success(`Imported ${data.imported} from ${data.bank_detected}${auto ? ` · auto-categorized ${data.categorized}` : ""}`);
      setText(""); setFilename("");
      onDone?.();
      onClose();
    } catch (err) {
      toast.error(apiErr(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-foreground/5 backdrop-blur-md flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="glass rounded-3xl p-7 w-full max-w-lg space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">Import transactions</h2>
            <p className="text-sm text-muted-foreground mt-1">Drop a CSV from ABN AMRO, ING, Rabobank, bunq, or any bank.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-foreground/5 rounded-lg"><X size={16} /></button>
        </div>

        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-1.5 font-semibold">Target account</div>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required
            className="w-full px-4 py-3 rounded-xl bg-secondary/40 border border-border">
            <option value="">Choose an account…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
          onClick={() => fileRef.current?.click()}
          data-testid="csv-dropzone"
          className="border-2 border-dashed border-border rounded-2xl p-8 text-center cursor-pointer hover:bg-foreground/5 transition"
        >
          {filename ? (
            <div className="flex items-center justify-center gap-2 text-sm">
              <FileText size={18} /> <span className="font-medium">{filename}</span>
            </div>
          ) : (
            <>
              <Upload size={28} className="mx-auto mb-2 text-muted-foreground" />
              <div className="text-sm font-medium">Drop CSV here, or click to browse</div>
            <div className="text-xs text-muted-foreground mt-1">We&apos;ll auto-detect your bank format</div>
            </>
          )}
          <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} data-testid="auto-categorize-checkbox" />
          <Sparkles size={14} /> Auto-categorize with AI (Claude)
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-full hover:bg-foreground/5">Cancel</button>
          <button data-testid="submit-csv-btn" type="submit" disabled={busy || !text || !accountId}
            className="px-5 py-2.5 rounded-full bg-foreground text-background font-medium disabled:opacity-50">
            {busy ? "Importing…" : "Import"}
          </button>
        </div>
      </form>
    </div>
  );
}

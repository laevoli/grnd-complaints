"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, ClipboardPaste, FileText, Upload } from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  ErrorNotice,
  PageHeader,
  SectionCard,
} from "@/components/ui";

const template = `язык: ru
сервер: 19
номер жб: 4113357
от кого: Maxim_Vpotoke
на кого: Hanbenri_Kamssynt
кто обработал: Derek_Gold
время подачи: 08.11.2026, 22:07:51
время закрытия: 08.11.2026, 22:09:55`;

const fieldLabels = ["Язык", "Сервер", "Номер жалобы", "От кого", "На кого", "Обработал", "Подана", "Закрыта"];

export default function BulkImportPanel() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<number | null>(null);
  const lineCount = useMemo(() => text.split("\n").filter((line) => line.trim()).length, [text]);
  const blockCount = Math.floor(lineCount / 8);

  async function submitImport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const response = await fetch("/api/complaints/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить жалобы");
      setResult(data.inserted ?? 0);
      setText("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={Upload}
        eyebrow="Импорт данных"
        title="Загрузить жалобы"
        description="Добавьте одну или несколько жалоб одним действием"
        actions={<Badge tone="violet"><FileText size={12} />Формат: 8 строк на жалобу</Badge>}
      />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <SectionCard title="Данные жалоб" description="Каждое поле — на отдельной строке; блоки можно разделять пустой строкой" action={<button type="button" onClick={() => { setText(template); setError(""); setResult(null); }} className={buttonSecondaryClassName + " !px-3 !py-2 text-xs"}><ClipboardPaste size={14} />Вставить шаблон</button>}>
          <form onSubmit={submitImport}>
            <textarea
              value={text}
              onChange={(event) => { setText(event.target.value); setResult(null); }}
              className="min-h-[320px] w-full resize-y rounded-xl border border-slate-700 bg-slate-950/80 p-4 font-mono text-sm leading-7 text-slate-200 outline-none transition placeholder:text-slate-600 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
              placeholder={template}
              spellCheck={false}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{lineCount} строк · {blockCount} {blockCount === 1 ? "блок" : "блоков"}</p>
              <button type="submit" className={buttonPrimaryClassName} disabled={loading || !text.trim()}><Upload size={16} />{loading ? "Загружаем…" : "Загрузить жалобы"}</button>
            </div>
          </form>
          {error && <div className="mt-4"><ErrorNotice message={error} /></div>}
          {result !== null && <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-800/70 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200"><CheckCircle2 size={17} />Добавлено жалоб: {result}</div>}
        </SectionCard>

        <div className="space-y-5">
          <SectionCard title="Поля формы" description="Порядок строк важен для корректного разбора">
            <ol className="space-y-3">
              {fieldLabels.map((label, index) => (
                <li key={label} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-[11px] font-bold text-violet-300">{String(index + 1).padStart(2, "0")}</span>
                  <span className="text-sm text-slate-300">{label}</span>
                  {index < 7 && <ArrowRight size={12} className="ml-auto text-slate-700" />}
                </li>
              ))}
            </ol>
          </SectionCard>
          <div className="glass-surface rounded-2xl border border-violet-900/60 bg-gradient-to-br from-violet-950/50 to-slate-900/80 p-5">
            <div className="flex items-start gap-3"><div className="rounded-xl bg-violet-500/10 p-2.5 text-violet-300"><AlertCircle size={18} /></div><div><h3 className="font-semibold text-white">Пакетная загрузка</h3><p className="mt-1 text-sm leading-6 text-slate-400">Вставьте несколько блоков подряд. Система обработает каждый блок отдельно и сообщит, если формат одной из жалоб неверный.</p></div></div>
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/50 p-3 font-mono text-xs leading-5 text-slate-500">Блок 1 · 8 строк<br />пустая строка<br />Блок 2 · 8 строк</div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";
import { useState } from "react";
import {
  RefreshCw, CheckCircle2, AlertCircle, Info,
  UserPlus, UserMinus, ArrowUpDown, Layers
} from "lucide-react";
interface SyncResult {
  parsed: number;
  added: string[];
  updated: string[];
  removed: string[];
}
const EXAMPLE = `Leo_Cristal 4
Jimmy_Doronov 4
Dimysha_Cantrell 4
Nastylka_Legenda 4
Marina_Sergeevichna 3
Vania_Walker 3
Kirill_Qwertyawa 3
Denis_Danilkenko 3
Kamil_Hanma 3
Roman_Handsome 3`;
export default function SyncAdminsPanel() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Live preview of parsed lines
  function parsePreview(raw: string) {
    const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    const result: { username: string; level: number; ok: boolean }[] = [];
    for (const line of lines) {
      const match = line.match(/^(.+?)[\s\t|]+(\d+)[\s\t]*$/);
      if (match) {
        const username = match[1].trim();
        const level = parseInt(match[2], 10);
        result.push({ username, level, ok: username.length <= 64 && Number.isSafeInteger(level) && level >= 1 && level <= 6 });
      } else {
        // try just showing the line as unrecognized
        result.push({ username: line, level: 0, ok: false });
      }
    }
    return result;
  }
  const preview = text.trim() ? parsePreview(text) : [];
  const validCount = preview.filter((p) => p.ok).length;
  const invalidCount = preview.length - validCount;
  const handleSync = async () => {
    if (mode === "replace" && !window.confirm(`Будут удалены администраторы, которых нет в списке из ${validCount} распознанных строк. История жалоб сохранится. Продолжить?`)) return;
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const res = await fetch("/api/admins/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Ошибка");
      } else {
        setResult(data);
        setText("");
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };
  const LEVEL_COLORS: Record<number, string> = {
    1: "bg-gray-700 text-gray-200",
    2: "bg-green-800/60 text-green-300",
    3: "bg-blue-800/60 text-blue-300",
    4: "bg-purple-800/60 text-purple-300",
    5: "bg-yellow-800/60 text-yellow-300",
    6: "bg-amber-800/60 text-amber-200",
  };
  return (
    <div className="space-y-6 fade-in">
      <div className="flex items-start gap-3">
        <span className="page-heading-icon" aria-hidden="true"><Layers size={21} /></span>
        <div>
          <h2 className="text-xl font-bold text-white">Синхронизация администраторов</h2>
          <p className="text-sm text-slate-300/75 mt-0.5">
            Вставьте список с никами и уровнями — сайт сам обновит состав
          </p>
        </div>
      </div>
      {/* Info block */}
      <div className="glass-surface bg-blue-950/40 border border-blue-800/40 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <Info size={18} className="text-blue-400 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-blue-200 space-y-1.5">
            <p className="font-semibold text-blue-300">Формат строки:</p>
            <p>
              Каждая строка: <code className="bg-blue-900/50 px-1.5 py-0.5 rounded font-mono">НикнеймАдмина ЛВЛ</code>
            </p>
            <p>Разделитель между ником и уровнем — пробел, таб или символ <code className="bg-blue-900/50 px-1 rounded">|</code></p>
            <p>Можно вставлять скопированный список прямо из таблицы игры.</p>
          </div>
        </div>
      </div>
      {/* Mode selector */}
      <div>
        <p className="text-sm text-gray-400 mb-2">Режим синхронизации:</p>
        <div className="flex gap-2">
          <button
            onClick={() => setMode("merge")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
              mode === "merge"
                ? "bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-900/30"
                : "bg-gray-800 border-gray-700 text-gray-400 hover:text-white"
            }`}
          >
            <Layers size={15} />
            <div className="text-left">
              <div>Слияние</div>
              <div className="text-xs opacity-70">Добавить новых, обновить уровни</div>
            </div>
          </button>
          <button
            onClick={() => setMode("replace")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
              mode === "replace"
                ? "bg-red-700 border-red-600 text-white shadow-lg shadow-red-900/30"
                : "bg-gray-800 border-gray-700 text-gray-400 hover:text-white"
            }`}
          >
            <ArrowUpDown size={15} />
            <div className="text-left">
              <div>Замена</div>
              <div className="text-xs opacity-70">Удалить отсутствующих + обновить</div>
            </div>
          </button>
        </div>
        {mode === "replace" && (
          <p className="text-xs text-red-400 mt-2 flex items-center gap-1.5">
            <AlertCircle size={12} />
            Администраторы не из списка будут удалены из БД (жалобы останутся)
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Input */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm text-gray-400">
              Список администраторов
              {text.trim() && (
                <span className="ml-2 text-purple-400">
                  ({validCount} распознано)
                </span>
              )}
            </label>
            <button
              onClick={() => setText(EXAMPLE)}
              className="text-xs text-gray-500 hover:text-purple-400 transition-colors underline underline-offset-2"
            >
              вставить пример
            </button>
          </div>
          <textarea
            maxLength={100000}
            value={text}
            onChange={(e) => { setText(e.target.value); setResult(null); setError(null); }}
            rows={14}
            placeholder={`Leo_Cristal 4\nJimmy_Doronov 4\nNastylka_Legenda 4\nSlipki_Well 3\nUwu_Dojo 3\n...`}
            className="w-full bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-600 font-mono focus:outline-none focus:border-purple-500 resize-y leading-relaxed"
          />
          {invalidCount > 0 && <p className="mt-2 text-xs text-red-400">Исправьте строки, отмеченные крестиком: никнейм до 64 символов и целый уровень от 1 до 6.</p>}
        </div>
        {/* Live preview */}
        <div>
          <p className="text-sm text-gray-400 mb-2">Предпросмотр</p>
          <div className="glass-surface bg-gray-900 border border-gray-700 rounded-xl overflow-hidden" style={{ minHeight: "14rem" }}>
            {preview.length === 0 ? (
              <div className="flex items-center justify-center h-full py-16 text-gray-600 text-sm">
                Введите список слева
              </div>
            ) : (
              <div className="divide-y divide-gray-800/60">
                {/* Header */}
                <div className="flex items-center px-4 py-2 bg-gray-800/60">
                  <span className="flex-1 text-xs text-gray-500 font-medium uppercase tracking-wide">NickName</span>
                  <span className="text-xs text-gray-500 font-medium uppercase tracking-wide w-12 text-center">LVL</span>
                </div>
                {preview.map((p, i) => (
                  <div
                    key={i}
                    className={`flex items-center px-4 py-2 ${
                      i % 2 === 0 ? "bg-gray-900/60" : "bg-gray-800/20"
                    } ${!p.ok ? "opacity-50" : ""}`}
                  >
                    <span className={`flex-1 text-sm font-medium ${p.ok ? "text-white" : "text-red-400 line-through"}`}>
                      {p.username}
                    </span>
                    {p.ok ? (
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-lg w-12 text-center ${LEVEL_COLORS[p.level] ?? "bg-gray-700 text-gray-300"}`}>
                        {p.level}
                      </span>
                    ) : (
                      <span className="text-xs text-red-500 w-12 text-center">❌</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Submit */}
      <button
        onClick={handleSync}
        disabled={loading || validCount === 0 || invalidCount > 0}
        className={`flex items-center gap-2 px-6 py-3 rounded-xl font-semibold transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${
          mode === "replace"
            ? "bg-red-700 hover:bg-red-600 text-white shadow-red-900/30"
            : "bg-purple-600 hover:bg-purple-700 text-white shadow-purple-900/30"
        }`}
      >
        <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
        {loading
          ? "Синхронизация..."
          : mode === "replace"
          ? `Заменить состав (${validCount} чел.)`
          : `Синхронизировать (${validCount} чел.)`}
      </button>
      {/* Result */}
      {result && (
        <div className="bg-green-950/30 border border-green-800/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-green-300 font-semibold">
            <CheckCircle2 size={20} />
            Синхронизация завершена — обработано {result.parsed} строк
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Added */}
            <div className="bg-green-900/20 rounded-lg p-3 border border-green-800/30">
              <div className="flex items-center gap-2 text-green-400 text-xs font-semibold uppercase mb-2">
                <UserPlus size={13} /> Добавлено ({result.added.length})
              </div>
              {result.added.length === 0 ? (
                <p className="text-xs text-gray-500">Нет новых</p>
              ) : (
                <ul className="space-y-0.5">
                  {result.added.map((u) => (
                    <li key={u} className="text-sm text-green-300 font-mono">{u}</li>
                  ))}
                </ul>
              )}
            </div>
            {/* Updated */}
            <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-800/30">
              <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold uppercase mb-2">
                <ArrowUpDown size={13} /> Обновлено ({result.updated.length})
              </div>
              {result.updated.length === 0 ? (
                <p className="text-xs text-gray-500">Нет изменений</p>
              ) : (
                <ul className="space-y-0.5">
                  {result.updated.map((u) => (
                    <li key={u} className="text-sm text-blue-300 font-mono">{u}</li>
                  ))}
                </ul>
              )}
            </div>
            {/* Removed */}
            <div className="bg-red-900/20 rounded-lg p-3 border border-red-800/30">
              <div className="flex items-center gap-2 text-red-400 text-xs font-semibold uppercase mb-2">
                <UserMinus size={13} /> Удалено ({result.removed.length})
              </div>
              {result.removed.length === 0 ? (
                <p className="text-xs text-gray-500">Никого не удалено</p>
              ) : (
                <ul className="space-y-0.5">
                  {result.removed.map((u) => (
                    <li key={u} className="text-sm text-red-300 font-mono">{u}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      {error && (
        <div className="bg-red-950/30 border border-red-800/40 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle size={20} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-red-300 mb-1">Ошибка</p>
            <p className="text-sm text-red-400">{error}</p>
          </div>
        </div>
      )}
    </div>
  );
}

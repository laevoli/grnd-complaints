"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { canWriteAccess, useAppAccess } from "@/components/AppAccessContext";
import {
  Award,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardList,
  Coins,
  Crown,
  Save,
  Users,
} from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  ErrorNotice,
  inputClassName,
  LoadingState,
  MetricCard,
  PageHeader,
  SectionCard,
} from "@/components/ui";
import { parseAdminRosterText } from "@/lib/admin-roster";
import { isCompensatedAdminLevel } from "@/lib/admin-level-rules";
import { formatWeeklyReport, WEEKLY_REPORT_RATE_GC } from "@/lib/weekly-report";

type Admin = {
  id: number;
  username: string;
  level: number;
  discordTag?: string | null;
};

type SalaryBonus = { id: number; type: string; amount: number };
type SalaryRow = { admin: string; complaints: number; bonuses: SalaryBonus[]; total?: number };
type SalaryResponse = {
  weekKey: string;
  monday: string;
  sunday: string;
  data: SalaryRow[];
  weeklyCounts?: { admin: string; complaints: number }[];
  firstNormCompletion?: { username: string; level: number; completedAt: string } | null;
  bonusDataAvailable?: boolean;
};

type ReportAdmin = Admin & { complaints: number; base: number };

const REPORT_ORDER_KEY = "admintrack-weekly-report-order";
const REPORT_ROSTER_KEY = "admintrack-weekly-report-roster";
const ROLE_MENTION_DEFAULT = "1137768285857906849";
const USER_MENTION_DEFAULT = "359324622182809603";
const blankRosterExample = [
  "Leo_Cristal | 3 | 359324622182809603",
  "Jimmy_Doronov | 3 | <@123456789012345678>",
].join("\n");

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function mondayKey(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  return toDateKey(monday);
}

function addDays(dateKey: string, count: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day + count, 12);
  return toDateKey(date);
}

function russianDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-");
  return `${day}.${month}.${year}`;
}

function rosterTextFromStorage() {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(REPORT_ROSTER_KEY) ?? "";
  } catch {
    return "";
  }
}

function autoOrderFromStorage() {
  if (typeof window === "undefined") return [] as string[];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(REPORT_ORDER_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [] as string[];
  }
}

export default function WeeklyReportPanel() {
  const canWrite = canWriteAccess(useAppAccess());
  const [week, setWeek] = useState(mondayKey());
  const [salary, setSalary] = useState<SalaryResponse | null>(null);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [rosterOrder, setRosterOrder] = useState<string[]>(() => autoOrderFromStorage());
  const [rosterInput, setRosterInput] = useState(() => rosterTextFromStorage());
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [savingRoster, setSavingRoster] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [firstNormUsername, setFirstNormUsername] = useState("");
  const [curatorUsername, setCuratorUsername] = useState("");
  const [roleMentionId, setRoleMentionId] = useState(ROLE_MENTION_DEFAULT);
  const [userMentionId, setUserMentionId] = useState(USER_MENTION_DEFAULT);
  const [copied, setCopied] = useState(false);
  const reportRef = useRef<HTMLTextAreaElement | null>(null);

  const parsedRoster = useMemo(() => parseAdminRosterText(rosterInput), [rosterInput]);

  useEffect(() => {
    let active = true;
    fetch(`/api/salary?week=${encodeURIComponent(week)}`, { cache: "no-store" })
      .then(async (salaryResponse) => {
        const salaryData = await salaryResponse.json() as SalaryResponse & { error?: string };
        if (!salaryResponse.ok) throw new Error(salaryData.error || "Не удалось загрузить расчёт недели");

        const adminsResponse = await fetch("/api/admins?order=created", { cache: "no-store" });
        const adminData = await adminsResponse.json() as Admin[] | { error?: string };
        if (!adminsResponse.ok || !Array.isArray(adminData)) {
          throw new Error(!Array.isArray(adminData) && adminData.error ? adminData.error : "Не удалось загрузить состав администраторов");
        }
        return { salaryData, adminData };
      })
      .then(({ salaryData, adminData }) => {
        if (!active) return;
        setSalary(salaryData);
        setAdmins(adminData);
        const assignedBonus = salaryData.data.flatMap((row) => row.bonuses.map((bonus) => ({ ...bonus, admin: row.admin })));
        const assignedNorm = assignedBonus.find((bonus) => bonus.type === "norm_first")?.admin;
        const assignedCurator = assignedBonus.find((bonus) => bonus.type === "most_active")?.admin;
        const preferredOrder = new Map(rosterOrder.map((username, index) => [username, index]));
        const leader = adminData
          .filter((admin) => isCompensatedAdminLevel(admin.level))
          .map((admin) => ({ admin: admin.username, complaints: salaryData.data.find((row) => row.admin === admin.username)?.complaints ?? 0 }))
          .sort((a, b) => (preferredOrder.get(a.admin) ?? Number.MAX_SAFE_INTEGER) - (preferredOrder.get(b.admin) ?? Number.MAX_SAFE_INTEGER))
          .reduce<{ admin: string; complaints: number } | null>((best, row) => {
            if (row.complaints <= 0 || (best && best.complaints >= row.complaints)) return best;
            return row;
          }, null)?.admin;
        setFirstNormUsername(salaryData.firstNormCompletion?.username ?? assignedNorm ?? "");
        setCuratorUsername(assignedCurator ?? leader ?? "");
        setError("");
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Ошибка загрузки отчёта");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [week, reloadKey, rosterOrder]);

  const reportAdmins = useMemo(() => {
    const countRows = salary?.weeklyCounts ?? (salary?.data ?? []).map((row) => ({ admin: row.admin, complaints: row.complaints }));
    const counts = new Map(countRows.map((row) => [row.admin, row.complaints]));
    if (parsedRoster.errors.length === 0 && parsedRoster.entries.length > 0) {
      return parsedRoster.entries
        .filter((entry) => isCompensatedAdminLevel(entry.level))
        .map((entry, index) => {
          const existing = admins.find((admin) => admin.username === entry.username);
          const complaints = counts.get(entry.username) ?? 0;
          return {
            id: existing?.id ?? -(index + 1),
            username: entry.username,
            level: entry.level,
            discordTag: entry.discordTag,
            complaints,
            base: complaints * WEEKLY_REPORT_RATE_GC,
          };
        });
    }

    const order = new Map(rosterOrder.map((username, index) => [username, index]));
    return admins
      .filter((admin) => isCompensatedAdminLevel(admin.level))
      .slice()
      .sort((a, b) => {
        const left = order.get(a.username);
        const right = order.get(b.username);
        if (left !== undefined || right !== undefined) {
          if (left === undefined) return 1;
          if (right === undefined) return -1;
          if (left !== right) return left - right;
        }
        return a.id - b.id || a.username.localeCompare(b.username);
      })
      .map((admin) => {
        const complaints = counts.get(admin.username) ?? 0;
        return { ...admin, complaints, base: complaints * WEEKLY_REPORT_RATE_GC };
      });
  }, [admins, parsedRoster, rosterOrder, salary]);

  const totals = useMemo(() => reportAdmins.reduce(
    (result, admin) => ({ complaints: result.complaints + admin.complaints, base: result.base + admin.base }),
    { complaints: 0, base: 0 },
  ), [reportAdmins]);
  const activeNormUsername = reportAdmins.some((admin) => admin.username === firstNormUsername) ? firstNormUsername : "";
  const activeCuratorUsername = reportAdmins.some((admin) => admin.username === curatorUsername) ? curatorUsername : "";
  const normBonus = activeNormUsername ? 100 : 0;
  const curatorBonus = activeCuratorUsername ? 150 : 0;
  const reportText = useMemo(() => formatWeeklyReport({
    startDate: russianDate(week),
    endDate: russianDate(addDays(week, 6)),
    admins: reportAdmins,
    firstNormUsername: activeNormUsername || null,
    curatorUsername: activeCuratorUsername || null,
    roleMentionId,
    userMentionId,
  }), [activeCuratorUsername, activeNormUsername, reportAdmins, roleMentionId, userMentionId, week]);

  const suggestedNorm = salary?.firstNormCompletion?.username
    ?? salary?.data.flatMap((row) => row.bonuses.map((bonus) => ({ ...bonus, admin: row.admin }))).find((bonus) => bonus.type === "norm_first")?.admin
    ?? "";
  const suggestedCurator = salary?.data
    .flatMap((row) => row.bonuses.map((bonus) => ({ ...bonus, admin: row.admin })))
    .find((bonus) => bonus.type === "most_active")?.admin
    ?? reportAdmins.reduce<ReportAdmin | null>((best, admin) => {
      if (admin.complaints <= 0 || (best && best.complaints >= admin.complaints)) return best;
      return admin;
    }, null)?.username
    ?? "";

  function changeWeek(dateValue: string) {
    if (!dateValue) return;
    const nextWeek = mondayKey(new Date(`${dateValue}T12:00:00`));
    if (nextWeek === week) return;
    setLoading(true);
    setError("");
    setWeek(nextWeek);
  }

  function moveWeek(direction: number) {
    const date = new Date(`${week}T12:00:00`);
    date.setDate(date.getDate() + direction * 7);
    changeWeek(toDateKey(date));
  }

  async function saveRoster() {
    if (!canWrite || parsedRoster.errors.length > 0 || parsedRoster.entries.length === 0) return;
    setSavingRoster(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admins/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admins: parsedRoster.entries }),
      });
      const result = await response.json() as { saved?: number; error?: string };
      if (!response.ok) throw new Error(result.error || "Не удалось сохранить список администраторов");

      const adminResponse = await fetch("/api/admins?order=created", { cache: "no-store" });
      const adminData = await adminResponse.json() as Admin[] | { error?: string };
      if (!adminResponse.ok || !Array.isArray(adminData)) {
        throw new Error(!Array.isArray(adminData) && adminData.error ? adminData.error : "Список сохранён, но не удалось обновить его на странице");
      }
      const nextOrder = parsedRoster.entries.map((entry) => entry.username);
      setAdmins(adminData);
      setRosterOrder(nextOrder);
      try {
        window.localStorage.setItem(REPORT_ORDER_KEY, JSON.stringify(nextOrder));
      } catch {
        // The roster is saved server-side even if this browser cannot retain its display order.
      }
      setNotice(`Сохранено записей: ${result.saved ?? parsedRoster.entries.length}. Существующие отпуска и фото не изменены.`);
      setLoading(true);
      setReloadKey((current) => current + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка сохранения списка");
    } finally {
      setSavingRoster(false);
    }
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(reportText);
      setError("");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = reportRef.current;
      if (textarea) {
        textarea.focus();
        textarea.select();
      }
      setError("Не удалось скопировать автоматически — выделите текст отчёта и скопируйте его вручную.");
    }
  }

  function resetAwards() {
    setFirstNormUsername(suggestedNorm);
    setCuratorUsername(suggestedCurator);
  }

  return (
    <div key={week} className="fade-in">
      <PageHeader
        icon={ClipboardList}
        eyebrow="Автоматический расчёт"
        title="Текстовый отчёт за неделю"
        description="Считает закрытые жалобы по кураторам, выплаты и награды, затем собирает сообщение для Discord по единому шаблону."
        actions={<div className="flex flex-wrap items-center gap-2">
          <button type="button" title="Предыдущая неделя" className={`${buttonSecondaryClassName} !px-2.5`} onClick={() => moveWeek(-1)}><ChevronLeft size={16} /></button>
          <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200">
            <CalendarDays size={14} className="text-violet-300" />
            <span className="sr-only">Неделя отчёта</span>
            <input aria-label="Неделя отчёта" type="date" value={week} onChange={(event) => changeWeek(event.target.value)} className="!w-[145px] !border-0 !bg-transparent !p-0 text-xs" />
          </label>
          <button type="button" title="Следующая неделя" className={`${buttonSecondaryClassName} !px-2.5`} onClick={() => moveWeek(1)}><ChevronRight size={16} /></button>
        </div>}
      />
      {error && <ErrorNotice message={error} />}
      {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-700/40 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">{notice}</div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Закрыто жалоб" value={totals.complaints} detail="За выбранную неделю" icon={ClipboardList} tone="blue" />
        <MetricCard label="Базовая выплата" value={`${totals.base} GC`} detail={`${WEEKLY_REPORT_RATE_GC} GC за жалобу`} icon={Coins} tone="violet" />
        <MetricCard label="Кураторов в отчёте" value={reportAdmins.length} detail="Уровни 3 и 4, включая нулевые" icon={Users} tone="green" />
        <MetricCard label="Бонусы в тексте" value={`${normBonus + curatorBonus} GC`} detail="Первая норма +100 · куратор недели +150" icon={Award} tone="amber" />
      </div>

      {loading ? <LoadingState label="Считаем жалобы за неделю…" /> : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)]">
          <div className="space-y-5">
            <SectionCard
              title="Список администраторов"
              description="Вставьте строки «ник | уровень | Discord ID/тег». Черновик сразу меняет список и теги в отчёте; сохранение запишет его в состав команды."
              action={<Badge tone={parsedRoster.errors.length ? "amber" : "blue"}>{parsedRoster.entries.length} строк распознано</Badge>}
            >
              <textarea
                value={rosterInput}
                onChange={(event) => {
                  const value = event.target.value;
                  setRosterInput(value);
                  setNotice("");
                  try {
                    window.localStorage.setItem(REPORT_ROSTER_KEY, value);
                  } catch {
                    // A browser without local storage can still use the current pasted list.
                  }
                }}
                rows={5}
                maxLength={24000}
                className={`${inputClassName} resize-y font-mono text-xs leading-6`}
                placeholder={blankRosterExample}
                aria-label="Список администраторов: ник, уровень и Discord-тег"
              />
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="text-xs leading-5 text-slate-400">
                  <p>Пример: <code className="text-slate-200">Leo_Cristal | 3 | 359324622182809603</code></p>
                  <p>Повторная загрузка обновит уровень и Discord-тег, но сохранит фото, отпуск и инструктаж; пропущенные в списке записи не удаляются. В отчёт идут кураторы 3-го и 4-го уровней.</p>
                  {parsedRoster.errors.slice(0, 3).map((message) => <p key={message} className="mt-1 text-rose-300">{message}</p>)}
                  {parsedRoster.errors.length > 3 && <p className="mt-1 text-rose-300">И ещё ошибок: {parsedRoster.errors.length - 3}</p>}
                </div>
                <button type="button" onClick={() => void saveRoster()} disabled={!canWrite || savingRoster || parsedRoster.errors.length > 0 || parsedRoster.entries.length === 0} className={`${buttonPrimaryClassName} shrink-0`}>
                  <Save size={15} />{savingRoster ? "Сохраняем…" : "Сохранить список"}
                </button>
              </div>
              {!canWrite && <p className="mt-3 text-xs text-amber-200">В режиме только для чтения список нельзя сохранить. Обратитесь к владельцу или администратору с правом изменения состава.</p>}
            </SectionCard>

            <SectionCard
              title="Кому начислить награды"
              description="Предложения выбраны автоматически: первая норма определяется по времени закрытия 25-й жалобы, куратор недели — по наибольшему числу жалоб. Их можно изменить перед копированием."
              action={<button type="button" onClick={resetAwards} className={buttonSecondaryClassName + " !px-3 !py-2 text-xs"}>Автовыбор</button>}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-400">
                  <span className="mb-1.5 flex items-center gap-2 text-slate-300"><Award size={14} className="text-amber-300" />Первым выполнил норму (+100 GC)</span>
                  <select value={activeNormUsername} onChange={(event) => setFirstNormUsername(event.target.value)} className={inputClassName}>
                    <option value="">Не назначать</option>
                    {reportAdmins.map((admin) => <option key={admin.username} value={admin.username}>{admin.username} — {admin.complaints}/25</option>)}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-400">
                  <span className="mb-1.5 flex items-center gap-2 text-slate-300"><Crown size={14} className="text-amber-300" />Куратор недели (+150 GC)</span>
                  <select value={activeCuratorUsername} onChange={(event) => setCuratorUsername(event.target.value)} className={inputClassName}>
                    <option value="">Не назначать</option>
                    {reportAdmins.map((admin) => <option key={admin.username} value={admin.username}>{admin.username} — {admin.complaints} ЖБ</option>)}
                  </select>
                </label>
              </div>
              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/25 px-3.5 py-3 text-xs text-slate-400">
                {salary?.firstNormCompletion
                  ? <p>Первая норма по журналу: <span className="font-semibold text-emerald-200">{salary.firstNormCompletion.username}</span> · {new Date(salary.firstNormCompletion.completedAt).toLocaleString("ru-RU")}</p>
                  : <p>В журнале не найдено закрытие 25-й жалобы за выбранную неделю. Получателя можно выбрать вручную.</p>}
                {salary?.bonusDataAvailable === false && <p className="mt-1 text-amber-200">В CSV-снимке нет сохранённых назначений бонусов; используются автоматические подсказки.</p>}
              </div>
            </SectionCard>

            <SectionCard
              title="Упоминания в конце сообщения"
              description="По умолчанию подставлены Discord ID из вашего примера. Можно заменить или очистить поля."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-400">ID роли для кураторов<input value={roleMentionId} onChange={(event) => setRoleMentionId(event.target.value)} className={`${inputClassName} mt-1.5 font-mono`} placeholder="1137768285857906849" /></label>
                <label className="block text-xs font-medium text-slate-400">Дополнительное Discord-упоминание<input value={userMentionId} onChange={(event) => setUserMentionId(event.target.value)} className={`${inputClassName} mt-1.5 font-mono`} placeholder="359324622182809603" /></label>
              </div>
            </SectionCard>
          </div>

          <div className="space-y-5">
            <SectionCard
              title="Проверка расчёта"
              description="Нулевые значения также попадут в отчёт, как в образце."
              action={<Badge tone="violet">{russianDate(week)} — {russianDate(addDays(week, 6))}</Badge>}
            >
              {reportAdmins.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-400">Нет администраторов 3-го или 4-го уровня. Загрузите список с правильными уровнями.</p>
              ) : (
                <div className="space-y-2">
                  {reportAdmins.map((admin, index) => (
                    <div key={admin.username} className="weekly-report-row flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/25 px-3.5 py-3" style={{ animationDelay: `${Math.min(index * 32, 320)}ms` }}>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">{admin.username}</p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">Уровень {admin.level}{admin.discordTag ? ` · Discord ${admin.discordTag}` : " · нет Discord ID/тега"}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold text-white">{admin.complaints} ЖБ</p>
                        <p className="text-[11px] text-emerald-300">{admin.base} GC</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {reportAdmins.some((admin) => !admin.discordTag?.trim()) && <p className="mt-3 text-xs text-amber-200">У части кураторов не задан Discord-тег: в тексте у них будет только ник.</p>}
            </SectionCard>

            <SectionCard
              title="Готовый текст для Discord"
              description="Скопируйте и отправьте в канал. Упоминания администраторов создаются по Discord ID из списка."
              action={<button type="button" onClick={() => void copyReport()} className={buttonPrimaryClassName}><ClipboardCopy size={15} />{copied ? <><Check size={15} />Скопировано</> : "Скопировать текст"}</button>}
            >
              <textarea
                ref={reportRef}
                readOnly
                value={reportText}
                rows={25}
                className={`${inputClassName} min-h-[520px] resize-y whitespace-pre font-mono text-xs leading-6 text-slate-200`}
                aria-label="Сформированный текст недельного отчёта"
              />
              <p className="mt-3 text-xs text-slate-500">Формула: закрытые жалобы × {WEEKLY_REPORT_RATE_GC} GC + выбранные бонусы. В отчёт включаются все кураторы 3-го и 4-го уровня.</p>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}

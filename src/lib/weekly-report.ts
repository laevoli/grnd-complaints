export const WEEKLY_REPORT_RATE_GC = 5;
export const WEEKLY_REPORT_NORM_BONUS_GC = 100;
export const WEEKLY_REPORT_CURATOR_BONUS_GC = 150;

export type WeeklyReportAdmin = {
  username: string;
  level: number;
  discordTag?: string | null;
  complaints: number;
};

export type WeeklyReportOptions = {
  startDate: string;
  endDate: string;
  admins: readonly WeeklyReportAdmin[];
  firstNormUsername?: string | null;
  curatorUsername?: string | null;
  roleMentionId?: string;
  userMentionId?: string;
};

function formatAdminDiscordTag(value?: string | null) {
  const tag = value?.trim();
  if (!tag) return "";

  const mention = tag.match(/^<@!?(\d{17,20})>$/u);
  if (mention) return `<@${mention[1]}>`;

  const id = tag.replace(/^@/u, "");
  if (/^\d{17,20}$/u.test(id)) return `<@${id}>`;
  return tag.startsWith("@") ? tag : `@${tag}`;
}

function formatFooterMention(value: string | undefined, kind: "role" | "user") {
  const tag = value?.trim();
  if (!tag) return "";

  const existing = kind === "role"
    ? tag.match(/^<@&(\d{17,20})>$/u)
    : tag.match(/^<@!?(\d{17,20})>$/u);
  if (existing) return kind === "role" ? `<@&${existing[1]}>` : `<@${existing[1]}>`;

  const id = tag.replace(/^@/u, "");
  if (/^\d{17,20}$/u.test(id)) return kind === "role" ? `<@&${id}>` : `<@${id}>`;
  return tag;
}

function safeCount(value: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function formatWeeklyReport({
  startDate,
  endDate,
  admins,
  firstNormUsername = null,
  curatorUsername = null,
  roleMentionId = "1137768285857906849",
  userMentionId = "359324622182809603",
}: WeeklyReportOptions) {
  const normHeader = firstNormUsername
    ? `Первый выполнил норму: ${firstNormUsername} (+${WEEKLY_REPORT_NORM_BONUS_GC}GC)`
    : "Первый выполнил норму: —";
  const curatorHeader = curatorUsername
    ? `Куратор Недели: ${curatorUsername} (+${WEEKLY_REPORT_CURATOR_BONUS_GC}GC)`
    : "Куратор Недели: —";
  const lines = [
    `# Закрытые жалобы с ${startDate} по ${endDate} #`,
    "",
    `\`${curatorHeader}\n\n${normHeader}\``,
    "",
    "`КУРАТОРЫ:`",
    "",
  ];

  if (admins.length === 0) {
    lines.push("Нет администраторов 3-го или 4-го уровня в составе.");
    lines.push("");
  } else {
    admins.forEach((admin, index) => {
      const complaints = safeCount(admin.complaints);
      const base = complaints * WEEKLY_REPORT_RATE_GC;
      const mention = formatAdminDiscordTag(admin.discordTag);
      lines.push(`${admin.username}${mention ? ` ${mention}` : ""} ${complaints} = ${base} GC`);

      let bonusTotal = 0;
      if (firstNormUsername && admin.username === firstNormUsername) {
        lines.push(`+ ${WEEKLY_REPORT_NORM_BONUS_GC} GC ( Первый выполнил норму )`);
        bonusTotal += WEEKLY_REPORT_NORM_BONUS_GC;
      }
      if (curatorUsername && admin.username === curatorUsername) {
        lines.push(`+ ${WEEKLY_REPORT_CURATOR_BONUS_GC} GC ( Куратор Недели )`);
        bonusTotal += WEEKLY_REPORT_CURATOR_BONUS_GC;
      }
      if (bonusTotal > 0) lines.push(`Сумма: ${base + bonusTotal} GC`);
      if (index < admins.length - 1) {
        lines.push("");
        lines.push("========================");
        lines.push("");
      }
    });
    lines.push("");
  }

  lines.push(`\`Количество Кураторов: ${admins.length}\``);

  const roleMention = formatFooterMention(roleMentionId, "role");
  const userMention = formatFooterMention(userMentionId, "user");
  if (roleMention) {
    lines.push("");
    lines.push(`|| ${roleMention} ||`);
  }
  if (userMention) {
    lines.push("");
    lines.push(`|| ${userMention} ||`);
  }

  return lines.join("\n");
}

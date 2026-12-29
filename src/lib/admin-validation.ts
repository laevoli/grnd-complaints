import { boundedText, parseIsoDate, safeHttpsUrl } from "@/lib/http-security";

export function parseAdminFields(body: Record<string, unknown>) {
  const username = boundedText(body.username, 64);
  const level = body.level;
  const photoUrl = safeHttpsUrl(body.photoUrl);
  const discordTag = boundedText(body.discordTag, 64, { required: false });
  const onVacation = body.onVacation;
  const instructionPassed = body.instructionPassed;
  const startRaw = body.vacationStart;
  const endRaw = body.vacationEnd;
  const vacationStart = startRaw === undefined || startRaw === null || startRaw === "" ? null : parseIsoDate(startRaw);
  const vacationEnd = endRaw === undefined || endRaw === null || endRaw === "" ? null : parseIsoDate(endRaw);

  if (!username || username.length > 64) return { error: "Укажите никнейм длиной не более 64 символов" } as const;
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 6) {
    return { error: "Уровень должен быть целым числом от 1 до 6" } as const;
  }
  if (photoUrl === null) return { error: "Фото должно быть указано безопасной HTTPS-ссылкой" } as const;
  if (discordTag === null) return { error: "Discord Tag или ID не должен превышать 64 символа" } as const;
  if (typeof onVacation !== "boolean" || typeof instructionPassed !== "boolean") {
    return { error: "Некорректные значения статуса отпуска или инструктажа" } as const;
  }
  if ((startRaw !== undefined && startRaw !== null && startRaw !== "" && !vacationStart)
      || (endRaw !== undefined && endRaw !== null && endRaw !== "" && !vacationEnd)) {
    return { error: "Дата отпуска должна быть в формате ГГГГ-ММ-ДД" } as const;
  }
  if (vacationStart && vacationEnd && vacationStart > vacationEnd) {
    return { error: "Начало отпуска не может быть позже его окончания" } as const;
  }

  return {
    value: {
      username,
      level,
      photoUrl: photoUrl || null,
      discordTag: discordTag || null,
      onVacation,
      vacationStart,
      vacationEnd,
      instructionPassed,
    },
  } as const;
}

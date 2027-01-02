import { formatSpDateTime } from "@/lib/dates/sao-paulo";

/**
 * O período de um evento, em Brasília. Na lista (T11), só o que cabe no cartão: "10/03/2027 19:00" ou
 * "12/03 a 14/03/2027". Com `detailed` (T12, T2P e comprovante), também os horários: "10/03/2027, das
 * 19:00 às 22:00" ou "12/03/2027 19:00 a 14/03/2027 12:00".
 */
export function eventPeriod(startsAt: string | null, endsAt: string | null, { detailed = false } = {}): string {
  const start = formatSpDateTime(startsAt);
  if (!start) return "";
  const end = formatSpDateTime(endsAt);
  if (!end) return `${start.date} ${start.time}`;
  if (start.date === end.date) {
    return detailed ? `${start.date}, das ${start.time} às ${end.time}` : `${start.date} ${start.time}`;
  }
  if (detailed) return `${start.date} ${start.time} a ${end.date} ${end.time}`;
  const sameYear = start.date.slice(6) === end.date.slice(6);
  return `${sameYear ? start.date.slice(0, 5) : start.date} a ${end.date}`;
}

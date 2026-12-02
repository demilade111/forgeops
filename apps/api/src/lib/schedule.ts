import { CronExpressionParser } from "cron-parser";

const parse = (schedule: string, currentDate: Date) =>
  CronExpressionParser.parse(schedule, { currentDate, tz: "UTC" });

export function isSchedule(schedule: string) {
  if (schedule.trim().split(/\s+/).length !== 5) return false;
  try {
    parse(schedule, new Date());
    return true;
  } catch {
    return false;
  }
}

export const lastSlot = (schedule: string, now: Date) => parse(schedule, now).prev().toDate();

export const nextSlot = (schedule: string, now: Date) => parse(schedule, now).next().toDate();

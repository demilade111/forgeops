export const schedulePresets: [string, string][] = [
  ["*/15 * * * *", "Every 15 minutes"],
  ["0 * * * *", "Every hour"],
  ["0 */6 * * *", "Every 6 hours"],
  ["0 0 * * *", "Every day at 00:00 UTC"],
  ["0 3 * * *", "Every day at 03:00 UTC"],
  ["0 9 * * 1", "Every Monday at 09:00 UTC"],
];

export const describeSchedule = (schedule: string) =>
  schedulePresets.find(([cron]) => cron === schedule)?.[1] ?? `Cron ${schedule} (UTC)`;

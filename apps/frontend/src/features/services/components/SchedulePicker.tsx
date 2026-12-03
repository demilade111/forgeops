import { useState } from "react";
import { Input } from "@/components/ui/input";
import { schedulePresets } from "@/lib/schedule";

const select =
  "border-input h-9 w-full rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function SchedulePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (schedule: string) => void;
}) {
  const preset = schedulePresets.some(([cron]) => cron === value);
  const [custom, setCustom] = useState(!preset);
  return (
    <div className="space-y-2">
      <select
        className={select}
        aria-label="Schedule"
        value={custom ? "custom" : value}
        onChange={(e) => {
          const next = e.target.value;
          setCustom(next === "custom");
          if (next !== "custom") onChange(next);
        }}
      >
        {schedulePresets.map(([cron, label]) => (
          <option key={cron} value={cron}>
            {label}
          </option>
        ))}
        <option value="custom">Custom cron expression</option>
      </select>
      {custom ? (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0 3 * * *"
          aria-label="Cron expression"
          className="h-9 font-mono"
          required
        />
      ) : (
        <p className="text-muted-foreground font-mono text-xs">{value} (UTC)</p>
      )}
    </div>
  );
}

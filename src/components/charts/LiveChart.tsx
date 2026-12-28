import { useMemo, useCallback, useId } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { cn } from "@/lib/utils";

const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: "var(--obd-chart-tooltip-bg)",
  border: "1px solid var(--obd-chart-tooltip-border)",
  borderRadius: "8px",
  fontSize: "11px",
  color: "var(--obd-chart-text)",
} as const;

const EMPTY_LABEL_FORMATTER = () => "";

interface LiveChartProps {
  data: number[];
  label: string;
  unit: string;
  decimals?: number;
  color?: string;
  height?: number;
  className?: string;
  showAxis?: boolean;
  minDomain?: number;
  maxDomain?: number;
}

export default function LiveChart({
  data,
  label,
  unit,
  decimals = 1,
  color = "var(--obd-chart-cyan)",
  height = 120,
  className,
  showAxis = false,
  minDomain,
  maxDomain,
}: LiveChartProps) {
  const gradientId = useId();

  const tooltipFormatter = useCallback(
    (value: number | string | readonly (number | string)[] | undefined) => {
      const numericValue = typeof value === "number" ? value : Number(value ?? 0);
      return [`${numericValue.toFixed(decimals)} ${unit}`, label] as [string, string];
    },
    [unit, label, decimals]
  );

  const chartData = useMemo(
    () => data.map((value, i) => ({ index: i, value })),
    [data]
  );

  const currentValue = data[data.length - 1];

  return (
    <div className={cn("glass-card p-3", className)}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-obd-text-secondary">{label}</span>
        <span className="text-xs font-mono text-obd-text">
          {currentValue === undefined ? "—" : currentValue.toFixed(decimals)} <span className="text-obd-text-muted">{unit}</span>
        </span>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={chartData} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          {showAxis && (
            <>
              <XAxis dataKey="index" hide />
              <YAxis
                domain={[minDomain ?? "auto", maxDomain ?? "auto"]}
                hide
              />
            </>
          )}
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            formatter={tooltipFormatter}
            labelFormatter={EMPTY_LABEL_FORMATTER}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.5}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

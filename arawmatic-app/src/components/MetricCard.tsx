// MetricCard:
// - variant="value": Plain large bold numbers (for Idle M02, Complete M05, History M07 summary) — NO rings!
// - variant="donut": Circular progress ring (ONLY for active cycles M03/M04).

interface ValueMetricProps {
  variant: "value";
  label: string;
  value: string;
  caption?: string;
  valueColor?: string;
  compact?: boolean;
}

interface DonutMetricProps {
  variant: "donut";
  label: string;
  value: string;
  caption?: string;
  progress: number; // 0..1
  ringColor?: string;
}

export type MetricCardProps = ValueMetricProps | DonutMetricProps;

export function MetricCard(props: MetricCardProps) {
  if (props.variant === "value") {
    return (
      <div className="card">
        <span className="label-caps">{props.label}</span>
        <span
          className={`metric-card-value${props.compact ? " metric-card-value--sm" : ""}`}
          style={props.valueColor ? { color: props.valueColor } : undefined}
        >
          {props.value}
        </span>
        {props.caption && <span className="small-dim">{props.caption}</span>}
      </div>
    );
  }

  const r = 40;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0.02, Math.min(1, props.progress));
  const dashOffset = circumference * (1 - clamped);
  const stroke = props.ringColor ?? "var(--gauge-silver)";
  const isLongWord = props.value.length >= 9;
  const isWord = /[a-zA-Z]{4,}/.test(props.value);

  return (
    <div className="metric-donut-wrap">
      <div className="metric-donut-box">
        <svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="var(--gauge-track)"
            strokeWidth="6.5"
          />
          <circle
            className="metric-donut-ring"
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 46 46)"
          />
        </svg>
        <div className="metric-donut-center">
          <span
            className={`metric-donut-val${isLongWord ? " metric-donut-val--long" : isWord ? " metric-donut-val--word" : ""}`}
          >
            {props.value}
          </span>
        </div>
      </div>
      <span className="label-caps">{props.label}</span>
      {props.caption && <span className="small-dim">{props.caption}</span>}
    </div>
  );
}

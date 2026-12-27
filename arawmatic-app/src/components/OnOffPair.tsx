interface OnOffPairProps<T extends string> {
  value: T;
  leftValue: T;
  leftLabel: string;
  rightValue: T;
  rightLabel: string;
  inline?: boolean;
  disabled?: boolean;
  onChange: (next: T) => void;
}

export function OnOffPair<T extends string>({
  value,
  leftValue,
  leftLabel,
  rightValue,
  rightLabel,
  inline = false,
  disabled = false,
  onChange,
}: OnOffPairProps<T>) {
  return (
    <div
      className={`pair-toggle${inline ? " pair-toggle--inline" : ""}`}
      role="group"
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === leftValue}
        className={`pair-option${value === leftValue ? " pair-option--active" : ""}`}
        onClick={() => onChange(leftValue)}
      >
        {leftLabel}
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === rightValue}
        className={`pair-option${value === rightValue ? " pair-option--active" : ""}`}
        onClick={() => onChange(rightValue)}
      >
        {rightLabel}
      </button>
    </div>
  );
}

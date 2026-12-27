interface ActionButtonProps {
  title: string;
  subtitle?: string;
  variant: "amber" | "danger" | "success" | "light" | "secondary";
  compact?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
}

export function ActionButton({
  title,
  subtitle,
  variant,
  compact = false,
  disabled = false,
  type = "button",
  onClick,
}: ActionButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`btn btn--${variant}${compact ? " btn--compact" : ""}`}
    >
      <span className="btn-title">{title}</span>
      {subtitle && <span className="btn-sub">{subtitle}</span>}
    </button>
  );
}

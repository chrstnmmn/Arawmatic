import { ActuatorBit } from "../../shared/types";

interface ActuatorStatusStripProps {
  actuatorBits: number;
  labels: { uv: string; heater: string; fan: string; on: string; off: string };
}

export function ActuatorStatusStrip({ actuatorBits, labels }: ActuatorStatusStripProps) {
  const uvOn = (actuatorBits & ActuatorBit.UV) !== 0;
  const heaterOn = (actuatorBits & ActuatorBit.HEATER) !== 0;
  const fanOn = (actuatorBits & ActuatorBit.FAN) !== 0;

  const items = [
    { key: "uv", label: labels.uv, on: uvOn, color: "var(--sig-amber)" },
    { key: "heater", label: labels.heater, on: heaterOn, color: "var(--sig-amber)" },
    { key: "fan", label: labels.fan, on: fanOn, color: "var(--sig-cool)" },
  ];

  return (
    <div className="actuator-strip" aria-label="Actuator states">
      {items.map((item) => (
        <div
          key={item.key}
          className={`actuator-item${item.on ? " actuator-item--on" : ""}`}
        >
          <span
            className="actuator-dot"
            style={item.on ? { backgroundColor: item.color } : undefined}
            aria-hidden="true"
          />
          <span>
            {item.label}: {item.on ? labels.on : labels.off}
          </span>
        </div>
      ))}
    </div>
  );
}

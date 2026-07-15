import type { Device, DeviceGroup } from "../contract/types";
import "../styles/analysis.css";

type DeviceUse = "measure" | "train" | "measure_train";

interface DeviceChipProps {
  device: Device;
  group: Pick<DeviceGroup, "id" | "name">;
  use: DeviceUse;
}

const USE_LABELS: Record<DeviceUse, string> = {
  measure: "Measure",
  train: "Train",
  measure_train: "Measure + train",
};

export function DeviceChip({ device, group, use }: DeviceChipProps) {
  return (
    <article className="device-chip">
      <span className={`device-chip__facet device-chip__facet--${group.id}`} aria-hidden="true" />
      <span className="device-chip__copy">
        <strong>{device.name}</strong>
        <span>{group.name}</span>
      </span>
      <span className={`device-chip__use device-chip__use--${use}`}>{USE_LABELS[use]}</span>
    </article>
  );
}

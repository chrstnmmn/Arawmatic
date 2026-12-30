import { useEffect, useState } from "react";
import {
  formatDuration,
  type AppLanguage,
  type BatchSummary,
  type TelemetryPoint,
} from "../../shared/types";
import { ActionButton } from "../components/ActionButton";
import { ChartIcon, DownloadIcon } from "../components/BareIcons";
import { MetricCard } from "../components/MetricCard";
import { t } from "../i18n/strings";
import { downloadBatchCsv, fetchBatches, fetchBatchHistory } from "../lib/api";

type ChartTab = "temp_rh" | "moisture" | "acidity";

interface HistoryScreenProps {
  language: AppLanguage;
}

export function HistoryScreen({ language }: HistoryScreenProps) {
  const s = t(language);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [points, setPoints] = useState<TelemetryPoint[]>([]);
  const [chartTab, setChartTab] = useState<ChartTab>("temp_rh");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchBatches()
      .then((res) => {
        if (!active) return;
        setBatches(res.batches);
        if (res.batches.length > 0) {
          setSelectedId(res.batches[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    let active = true;
    fetchBatchHistory(selectedId).then((res) => {
      if (active) setPoints(res.points);
    });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const selectedBatch = batches.find((b) => b.id === selectedId) ?? null;

  const handleExport = async () => {
    if (selectedId === null) return;
    setExporting(true);
    try {
      await downloadBatchCsv(selectedId);
    } finally {
      setExporting(false);
    }
  };

  // Chart SVG coordinates
  const W = 320;
  const H = 160;
  const PAD_L = 30;
  const PAD_R = 12;
  const PAD_T = 14;
  const PAD_B = 24;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const renderChart = () => {
    if (points.length === 0) {
      return (
        <div className="card" style={{ alignItems: "center", padding: 28 }}>
          <span className="small-dim">{s.historyNoData}</span>
        </div>
      );
    }

    const maxElapsed = Math.max(1, points[points.length - 1].elapsedSec);
    const xOf = (elapsed: number) => PAD_L + (elapsed / maxElapsed) * innerW;

    const makePath = (vals: number[], minV: number, maxV: number) => {
      const span = maxV - minV || 1;
      return points
        .map((p, i) => {
          const x = xOf(p.elapsedSec);
          const y = PAD_T + (1 - (vals[i] - minV) / span) * innerH;
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
    };

    const makeDots = (vals: number[], minV: number, maxV: number, color: string) => {
      const span = maxV - minV || 1;
      return points.map((p, i) => {
        const x = xOf(p.elapsedSec);
        const y = PAD_T + (1 - (vals[i] - minV) / span) * innerH;
        return <circle key={p.id || i} cx={x} cy={y} r="3" fill={color} />;
      });
    };

    const tempVals = points.map((p) => p.tempC);
    const rhVals = points.map((p) => p.humidityRh);
    const moistVals = points.map((p) => p.moisturePct);
    const gasVals = points.map((p) => p.gasResOhm / 1000);

    const gridYs = [0, 0.5, 1].map((f) => PAD_T + f * innerH);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" aria-label="Batch history trend chart">
          {gridYs.map((y, idx) => (
            <line
              key={idx}
              x1={PAD_L}
              y1={y}
              x2={W - PAD_R}
              y2={y}
              stroke="var(--divider-hairline)"
              strokeWidth="1"
            />
          ))}

          {chartTab === "temp_rh" && (
            <>
              {/* 40°C safety ceiling */}
              <line
                x1={PAD_L}
                y1={PAD_T + (1 - (40 - 15) / (70 - 15)) * innerH}
                x2={W - PAD_R}
                y2={PAD_T + (1 - (40 - 15) / (70 - 15)) * innerH}
                stroke="var(--sig-danger)"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <path d={makePath(rhVals, 15, 70)} fill="none" stroke="var(--sig-cool)" strokeWidth="2.2" />
              {makeDots(rhVals, 15, 70, "var(--sig-cool)")}
              <path d={makePath(tempVals, 15, 70)} fill="none" stroke="var(--sig-amber)" strokeWidth="2.4" />
              {makeDots(tempVals, 15, 70, "var(--sig-amber)")}
              <text x="4" y={PAD_T + 6} fill="var(--tx-muted)" fontSize="9">70</text>
              <text x="4" y={PAD_T + innerH} fill="var(--tx-muted)" fontSize="9">15</text>
            </>
          )}

          {chartTab === "moisture" && (
            <>
              {/* 7% target moisture line */}
              <line
                x1={PAD_L}
                y1={PAD_T + (1 - 7 / 65) * innerH}
                x2={W - PAD_R}
                y2={PAD_T + (1 - 7 / 65) * innerH}
                stroke="var(--sig-ok)"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <path d={makePath(moistVals, 0, 65)} fill="none" stroke="var(--gauge-silver)" strokeWidth="2.4" />
              {makeDots(moistVals, 0, 65, "var(--gauge-silver)")}
              <text x="4" y={PAD_T + 6} fill="var(--tx-muted)" fontSize="9">65%</text>
              <text x="4" y={PAD_T + innerH} fill="var(--tx-muted)" fontSize="9">0%</text>
            </>
          )}

          {chartTab === "acidity" && (
            <>
              <line
                x1={PAD_L}
                y1={PAD_T + (1 - (40 - 15) / (55 - 15)) * innerH}
                x2={W - PAD_R}
                y2={PAD_T + (1 - (40 - 15) / (55 - 15)) * innerH}
                stroke="var(--sig-ok)"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <path d={makePath(gasVals, 15, 55)} fill="none" stroke="var(--sig-ok)" strokeWidth="2.4" />
              {makeDots(gasVals, 15, 55, "var(--sig-ok)")}
              <text x="4" y={PAD_T + 6} fill="var(--tx-muted)" fontSize="9">55</text>
              <text x="4" y={PAD_T + innerH} fill="var(--tx-muted)" fontSize="9">15</text>
            </>
          )}

          <text x={PAD_L} y={H - 6} fill="var(--tx-muted)" fontSize="9">0h</text>
          <text x={W - PAD_R - 18} y={H - 6} fill="var(--tx-muted)" fontSize="9">
            {formatDuration(maxElapsed)}
          </text>
        </svg>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 11, fontWeight: 600 }}>
          {chartTab === "temp_rh" && (
            <>
              <span style={{ color: "var(--sig-amber)" }}>● {s.historyLegendTemp}</span>
              <span style={{ color: "var(--sig-cool)" }}>● {s.historyLegendRh}</span>
              <span style={{ color: "var(--sig-danger)" }}>--- {s.historyLegendLimit}</span>
            </>
          )}
          {chartTab === "moisture" && (
            <>
              <span style={{ color: "var(--gauge-silver)" }}>● {s.historyLegendMoisture}</span>
              <span style={{ color: "var(--sig-ok)" }}>--- {s.historyLegendTarget}</span>
            </>
          )}
          {chartTab === "acidity" && (
            <span style={{ color: "var(--sig-ok)" }}>● {s.historyLegendAcidity}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <main className="app-main">
      <section className="panel">
        <div className="phase-header">
          <div className="phase-header-text">
            <h1 className="phase-title">{s.historyTitle}</h1>
            {selectedBatch && (
              <p className="phase-sub">
                {selectedBatch.label} • {new Date(selectedBatch.startedAt * 1000).toLocaleDateString()}
              </p>
            )}
          </div>
          <ChartIcon size={24} className="icon-breathe icon-breathe--amber" />
        </div>

        <div className="seg-tabs-3" role="tablist">
          {(
            [
              ["temp_rh", s.historyTabTempRh],
              ["moisture", s.historyTabMoisture],
              ["acidity", s.historyTabAcidity],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={chartTab === id}
              className={`seg-tab${chartTab === id ? " seg-tab--active" : ""}`}
              onClick={() => setChartTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="card" style={{ padding: 28, alignItems: "center" }}>
            <span className="small-dim">Loading...</span>
          </div>
        ) : (
          <div key={chartTab} className="chart-stage">
            {renderChart()}
          </div>
        )}
      </section>

      {selectedBatch && (
        <>
          <div className="metric-grid-2">
            <MetricCard
              variant="value"
              compact
              label={s.historySummaryDuration}
              value={formatDuration(selectedBatch.durationSec)}
            />
            <MetricCard
              variant="value"
              compact
              label={s.historySummaryMoisture}
              value={`${selectedBatch.finalMoisturePct.toFixed(1)}%`}
              valueColor="var(--sig-ok)"
            />
            <MetricCard
              variant="value"
              compact
              label={s.historySummaryPeak}
              value={`${selectedBatch.peakTempC.toFixed(1)}°C`}
              valueColor={selectedBatch.peakTempC >= 40 ? "var(--sig-danger)" : "var(--sig-amber)"}
            />
            <MetricCard
              variant="value"
              compact
              label={s.historySummaryAcidity}
              value={selectedBatch.acidityLabel}
            />
          </div>

          <ActionButton
            variant="secondary"
            compact
            title={exporting ? "..." : s.historyExportCsv}
            disabled={exporting}
            onClick={handleExport}
          />
        </>
      )}

      <section className="panel" style={{ gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 className="section-title">{s.historyPastBatches}</h2>
          <DownloadIcon size={16} color="var(--tx-muted)" />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {batches.map((b) => {
            const active = b.id === selectedId;
            return (
              <button
                key={b.id}
                type="button"
                className={`batch-item${active ? " batch-item--selected" : ""}`}
                onClick={() => setSelectedId(b.id)}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span className="batch-title">{b.label}</span>
                  <span className="batch-sub">
                    {formatDuration(b.durationSec)} • Peak {b.peakTempC.toFixed(1)}°C
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span className="batch-title">{b.finalMoisturePct.toFixed(1)}%</span>
                  <div className="batch-sub">{b.acidityLabel}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}

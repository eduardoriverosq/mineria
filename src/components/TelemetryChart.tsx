import type { EnvironmentalSensor } from '../types/monitoring';
import { evaluateSensorLevel } from '../utils/riskEngine';

interface TelemetryChartProps {
  sensor: EnvironmentalSensor;
}

export function TelemetryChart({ sensor }: TelemetryChartProps) {
  const width = 340;
  const height = 112;
  const padLeft = 38;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 20;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const history =
    Array.isArray(sensor.history) && sensor.history.length > 0
      ? sensor.history
      : [sensor.value, sensor.value];

  const allValues = [
    ...history,
    sensor.warningThreshold,
    sensor.criticalThreshold,
  ];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(rawMax - rawMin, 0.05);
  const minY = rawMin - span * 0.14;
  const maxY = rawMax + span * 0.14;

  const scaleX = (idx: number) =>
    padLeft + (idx / Math.max(history.length - 1, 1)) * plotW;
  const scaleY = (val: number) =>
    padTop + ((maxY - val) / (maxY - minY)) * plotH;

  const pathD = history
    .map((val, idx) => `${idx === 0 ? 'M' : 'L'} ${scaleX(idx).toFixed(1)} ${scaleY(val).toFixed(1)}`)
    .join(' ');

  const areaD = `${pathD} L ${scaleX(history.length - 1).toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${scaleX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const warnY = scaleY(sensor.warningThreshold);
  const critY = scaleY(sensor.criticalThreshold);
  const level = evaluateSensorLevel(sensor);
  const strokeColor =
    level === 'critica' ? '#EF4444' : level === 'preventiva' ? '#F59E0B' : '#06B6D4';

  const lastVal = history[history.length - 1];
  const lastX = scaleX(history.length - 1);
  const lastY = scaleY(lastVal);

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between mb-1.5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-200 truncate">{sensor.label}</p>
          <p className="text-[11px] text-slate-400">
            {sensor.code} · {sensor.source}
          </p>
        </div>
        <div className="text-right shrink-0 ml-3">
          <span className="text-base font-mono font-semibold tabular-nums text-slate-100">
            {sensor.value.toFixed(sensor.decimals)}
          </span>
          <span className="text-[11px] font-mono text-slate-400 ml-1">{sensor.unit}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-28 bg-[#080C12] border border-slate-800/90 rounded-md"
        role="img"
        aria-label={`Serie temporal de ${sensor.label}`}
      >
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((t) => {
          const y = padTop + t * plotH;
          const labelVal = maxY - t * (maxY - minY);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#1E293B"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono"
                style={{ fontSize: '9px' }}
              >
                {labelVal.toFixed(sensor.decimals === 0 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {/* Warning threshold dashed line */}
        <line
          x1={padLeft}
          y1={warnY}
          x2={width - padRight}
          y2={warnY}
          stroke="#F59E0B"
          strokeWidth="1"
          strokeDasharray="3 3"
          strokeOpacity="0.8"
        />

        {/* Critical threshold dashed line */}
        <line
          x1={padLeft}
          y1={critY}
          x2={width - padRight}
          y2={critY}
          stroke="#EF4444"
          strokeWidth="1"
          strokeDasharray="4 2"
          strokeOpacity="0.85"
        />

        {/* Subtle area fill */}
        <path d={areaD} fill={strokeColor} fillOpacity="0.1" />

        {/* Telemetry series line */}
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Current point indicator */}
        <circle cx={lastX} cy={lastY} r="3" fill={strokeColor} />

        {/* X axis ticks */}
        <text
          x={padLeft}
          y={height - 5}
          className="fill-slate-500 font-mono"
          style={{ fontSize: '9px' }}
        >
          -24h
        </text>
        <text
          x={padLeft + plotW / 2}
          y={height - 5}
          textAnchor="middle"
          className="fill-slate-500 font-mono"
          style={{ fontSize: '9px' }}
        >
          -12h
        </text>
        <text
          x={width - padRight}
          y={height - 5}
          textAnchor="end"
          className="fill-slate-400 font-mono"
          style={{ fontSize: '9px' }}
        >
          Ahora
        </text>
      </svg>

      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 mt-1">
        <span>
          Umbral preventivo: {sensor.comparison === 'below' ? '≤' : '≥'}{' '}
          {sensor.warningThreshold} {sensor.unit}
        </span>
        <span className="text-red-400/90">
          Crítico: {sensor.comparison === 'below' ? '≤' : '≥'} {sensor.criticalThreshold}{' '}
          {sensor.unit}
        </span>
      </div>
    </div>
  );
}

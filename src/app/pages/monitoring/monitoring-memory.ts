import { MemoryDiagnostics } from '../../services/monitoring-api.service';

export type MemoryLevel = 'ok' | 'warning' | 'critical';

export interface MemoryView {
  level: MemoryLevel;
  levelLabel: string;
  percent: number;
  growthLabel: string;
  sparkline: string;
}

const LEVEL_LABELS: Record<MemoryLevel, string> = {
  ok: 'Normal',
  warning: 'Atención: el heap supera el umbral de aviso',
  critical: 'Crítico: el heap está cerca del límite'
};

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 32;

export function memoryLevel(ratio: number, thresholds: MemoryDiagnostics['thresholds']): MemoryLevel {
  if (ratio >= thresholds.criticalRatio) return 'critical';
  if (ratio >= thresholds.warnRatio) return 'warning';
  return 'ok';
}

// Puntos de una polilínea SVG; con menos de dos muestras no hay tendencia que dibujar.
export function sparklinePoints(values: number[]): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return values.map((value, index) => {
    const x = (index / (values.length - 1)) * SPARK_WIDTH;
    const y = SPARK_HEIGHT - ((value - min) / range) * (SPARK_HEIGHT - 2) - 1;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

export function buildMemoryView(memory: MemoryDiagnostics): MemoryView | null {
  const current = memory.current;
  if (!current) return null;
  const level = memoryLevel(current.heapRatio, memory.thresholds);
  const growth = memory.growthMbPerMinute;
  return {
    level,
    levelLabel: LEVEL_LABELS[level],
    percent: Math.min(100, Math.max(0, Math.round(current.heapRatio * 1000) / 10)),
    growthLabel: growth === null ? 'Sin datos suficientes'
      : `${growth > 0 ? '+' : ''}${growth} MB/min`,
    sparkline: sparklinePoints(memory.recentHeapUsedMb)
  };
}

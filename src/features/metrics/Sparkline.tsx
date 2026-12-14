import React, { useId } from 'react';

interface SparklineProps {
  /** Valores de la serie, en orden cronológico. */
  values: number[];
  /** Color de la línea. */
  color?: string;
  width?: number;
  height?: number;
}

/**
 * Mini gráfico de líneas para las tarjetas de métricas.
 *
 * Es una línea sencilla con un degradado debajo: sirve para ver la forma de la
 * serie sin quitarle protagonismo al número grande de la tarjeta.
 */
export const Sparkline: React.FC<SparklineProps> = ({
  values,
  color = 'var(--color-brand)',
  width = 150,
  height = 48,
}) => {
  const gradientId = useId();

  if (values.length === 0) {
    return <div style={{ width, height }} />;
  }

  const max = Math.max(...values);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : width;

  const points = values.map((value, index) => {
    const x = index * step;
    const y = height - ((value - min) / range) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const line = points.join(' ');
  const area = `0,${height} ${line} ${width.toFixed(2)},${height}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

import React from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import { CHART_TOOLTIP_STYLE, truncateLabel } from './analytics-shared';

export function DonutChart({ data, nameKey = 'name', valueKey = 'value', colors, height = 260 }) {
  const rows = (data || []).filter((row) => Number(row[valueKey]) > 0);
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={rows} dataKey={valueKey} nameKey={nameKey} innerRadius="52%" outerRadius="78%" paddingAngle={2} strokeWidth={1}>
          {rows.map((row, index) => (
            <Cell key={row[nameKey] ?? index} fill={colors?.[row[nameKey]] ?? colors?.[index % colors.length] ?? '#991b1b'} />
          ))}
        </Pie>
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(value) => [value, 'Units']} />
        <Legend wrapperStyle={{ fontSize: '0.78rem' }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function HorizontalBarChart({ data, nameKey = 'name', valueKey = 'value', color = '#991b1b', height = 260, valueFormatter, nameFormatter }) {
  const rows = data || [];
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={valueFormatter} />
        <YAxis type="category" dataKey={nameKey} width={110} tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={nameFormatter || ((value) => truncateLabel(value, 16))} />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={valueFormatter ? (value, name) => [valueFormatter(value), name] : undefined} />
        <Bar dataKey={valueKey} fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function VerticalBarChart({ data, nameKey = 'name', valueKey = 'value', color = '#991b1b', height = 260, valueFormatter, nameFormatter }) {
  const rows = data || [];
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey={nameKey} tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={nameFormatter || ((value) => truncateLabel(value, 14))} interval={0} angle={-20} textAnchor="end" height={60} />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={valueFormatter} width={48} />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={valueFormatter ? (value, name) => [valueFormatter(value), name] : undefined} />
        <Bar dataKey={valueKey} fill={color} radius={[4, 4, 0, 0]} maxBarSize={42} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GroupedBarChart({ data, nameKey = 'name', bars, height = 280, valueFormatter }) {
  const rows = data || [];
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey={nameKey} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} tickFormatter={(value) => truncateLabel(value, 12)} interval={0} angle={-25} textAnchor="end" height={70} />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={valueFormatter} width={48} />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={valueFormatter ? (value, name) => [valueFormatter(value), name] : undefined} />
        <Legend wrapperStyle={{ fontSize: '0.78rem' }} />
        {bars.map((bar) => (
          <Bar key={bar.key} dataKey={bar.key} name={bar.name} fill={bar.color} radius={[3, 3, 0, 0]} maxBarSize={26} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StackedBarChart({ data, nameKey = 'name', segments, height = 300, valueFormatter }) {
  const rows = data || [];
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey={nameKey} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} tickFormatter={(value) => truncateLabel(value, 12)} interval={0} angle={-25} textAnchor="end" height={70} />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={valueFormatter} width={48} allowDecimals={false} />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={valueFormatter ? (value, name) => [valueFormatter(value), name] : undefined} cursor={{ fill: 'var(--color-surface-hover)' }} />
        <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
        {segments.map((segment) => (
          <Bar key={segment.key} dataKey={segment.key} name={segment.name} stackId="status" fill={segment.color} maxBarSize={46} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MultiLineChart({ data, xKey = 'period', lines, height = 280, valueFormatter }) {
  const rows = data || [];
  if (!rows.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
        <XAxis dataKey={xKey} tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }} tickFormatter={(value) => truncateLabel(value, 10)} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} tickFormatter={valueFormatter} width={48} />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={valueFormatter ? (value, name) => [valueFormatter(value), name] : undefined} />
        <Legend wrapperStyle={{ fontSize: '0.78rem' }} />
        {lines.map((line) => (
          <Line key={line.key} type="monotone" dataKey={line.key} name={line.name} stroke={line.color} strokeWidth={2} dot={false} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

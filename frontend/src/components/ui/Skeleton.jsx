import React from 'react';

export function Skeleton({ width = '100%', height = '1rem', borderRadius = 'var(--radius-md)', style = {} }) {
  return (
    <div
      className="skeleton-pulse"
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: 'var(--color-border)',
        opacity: 0.7,
        animation: 'pulseShimmer 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        ...style,
      }}
    />
  );
}

export function SkeletonKpiCard() {
  return (
    <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <Skeleton width="60%" height="0.875rem" />
      <Skeleton width="40%" height="1.75rem" />
      <Skeleton width="80%" height="0.75rem" />
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
        <Skeleton width="30%" height="1.25rem" />
        <Skeleton width="20%" height="2rem" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <Skeleton width="20%" height="1rem" />
          <Skeleton width="30%" height="1rem" />
          <Skeleton width="25%" height="1rem" />
          <Skeleton width="25%" height="1rem" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonChart() {
  return (
    <div className="card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <Skeleton width="40%" height="1.25rem" />
      <Skeleton width="100%" height="220px" borderRadius="var(--radius-lg)" />
    </div>
  );
}

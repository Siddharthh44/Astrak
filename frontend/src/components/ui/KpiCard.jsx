import React from 'react';
import { NavLink } from 'react-router-dom';

export function KpiCard({ label, value, icon: Icon, subtitle, to, tone = 'default' }) {
  const content = (
    <div className={`kpi-card kpi-card--${tone}`}>
      <div className="kpi-card-header">
        <span className="kpi-card-label">{label}</span>
        {Icon && (
          <span className={`kpi-card-icon kpi-card-icon--${tone}`}>
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="kpi-card-value">{value ?? '—'}</div>
      {subtitle && <div className="kpi-card-subtitle">{subtitle}</div>}
    </div>
  );

  if (to) {
    return (
      <NavLink to={to} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
        {content}
      </NavLink>
    );
  }
  return content;
}

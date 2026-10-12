import React from 'react';
import { FileText, Download } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function ReportsPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Operational Reports & Exports</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Filterable fleet reports in Asia/Kolkata timezone with synchronous or async CSV/XLSX/PDF export
          </p>
        </div>
        {hasPermission(PERMISSIONS.REPORTS_EXPORT) && (
          <button className="btn btn-secondary">
            <Download size={16} />
            <span>Export Report Data</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <FileText size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Standardized Enterprise Reports</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Covers Equipment Inventory, Allocations, Movements, Operating Hours, Serviceable Utilization, Maintenance Due, Repairs, Requirements, and Audit Activity.
        </p>
        <span className="status-badge AVAILABLE">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}

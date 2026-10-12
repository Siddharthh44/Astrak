import React, { useState, useEffect } from 'react';
import { equipmentApi } from '../../api/equipment.api';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMaintenanceDisplay } from '../../utils/maintenanceCalc';
import { Wrench, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

export function MaintenanceListPage() {
  const [equipmentList, setEquipmentList] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    equipmentApi.getEquipmentList().then((res) => {
      setEquipmentList(res.data?.data || []);
      setLoading(false);
    });
  }, []);

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
          Preventive Maintenance & 250-Hour Threshold Monitoring
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
          Deterministic 250-operating-hour notification cycle and active work order management
        </p>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid-cols-4" style={{ marginBottom: '1.5rem' }}>
        <div className="kpi-card" style={{ borderLeft: '4px solid var(--color-alert-overdue-text)' }}>
          <div className="kpi-title">Overdue Maintenance (&gt;250h)</div>
          <div className="kpi-value" style={{ color: 'var(--color-alert-overdue-text)' }}>1</div>
          <div className="kpi-subtext">Immediate servicing required</div>
        </div>
        <div className="kpi-card" style={{ borderLeft: '4px solid var(--color-alert-upcoming-text)' }}>
          <div className="kpi-title">Upcoming Alerts (≤50h left)</div>
          <div className="kpi-value" style={{ color: 'var(--color-alert-upcoming-text)' }}>1</div>
          <div className="kpi-subtext">Precautionary awareness window</div>
        </div>
        <div className="kpi-card" style={{ borderLeft: '4px solid var(--color-primary)' }}>
          <div className="kpi-title">Active PM Work Orders</div>
          <div className="kpi-value">1</div>
          <div className="kpi-subtext">WO-PM-042 in progress</div>
        </div>
        <div className="kpi-card" style={{ borderLeft: '4px solid var(--color-alert-normal-text)' }}>
          <div className="kpi-title">Normal Operating Band</div>
          <div className="kpi-value" style={{ color: 'var(--color-alert-normal-text)' }}>3</div>
          <div className="kpi-subtext">&gt; 50 hours until next threshold</div>
        </div>
      </div>

      {/* Fleet 250-Hour Threshold Status Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Equipment</th>
              <th>Current Status</th>
              <th>Latest Verified Meter</th>
              <th>Last PM Reading</th>
              <th>Hours Since PM</th>
              <th>250h Cycle Progress</th>
              <th>Hours Remaining</th>
              <th>Alert Level</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Calculating maintenance cycles...
                </td>
              </tr>
            ) : (
              equipmentList.map((eq) => {
                const maint = getMaintenanceDisplay(eq.maintenanceSummary);
                const pct = maint.progressPercent ?? 0;
                return (
                  <tr key={eq.id}>
                    <td>
                      <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{eq.equipmentCode}</div>
                      <div style={{ fontSize: '0.8125rem' }}>{eq.name}</div>
                    </td>
                    <td>
                      <StatusBadge status={eq.currentStatus} />
                    </td>
                    <td style={{ fontWeight: 600 }}>{eq.latestVerifiedHours} hrs</td>
                    <td>{eq.lastMaintenanceHours} hrs</td>
                    <td>{maint.hoursSince} hrs</td>
                    <td style={{ minWidth: '160px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <div
                          style={{
                            flex: 1,
                            height: '8px',
                            backgroundColor: 'var(--color-surface-hover)',
                            borderRadius: '4px',
                            overflow: 'hidden',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.min(100, pct)}%`,
                              height: '100%',
                              backgroundColor:
                                pct >= 100
                                  ? 'var(--color-alert-overdue-text)'
                                  : pct >= 80
                                  ? 'var(--color-alert-upcoming-text)'
                                  : 'var(--color-alert-normal-text)',
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, minWidth: '35px' }}>{pct}%</span>
                      </div>
                    </td>
                    <td>
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            maint.hoursRemaining < 0
                              ? 'var(--color-alert-overdue-text)'
                              : maint.hoursRemaining <= 50
                              ? 'var(--color-alert-upcoming-text)'
                              : 'var(--color-text-primary)',
                        }}
                      >
                        {maint.hoursRemaining} hrs
                      </span>
                    </td>
                    <td>
                      <MaintenanceAlert level={maint.alertLevel} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { equipmentApi } from '../../api/equipment.api';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { EQUIPMENT_STATUS, EQUIPMENT_STATUS_LABELS } from '../../utils/constants';
import { getMaintenanceDisplay } from '../../utils/maintenanceCalc';
import { Search, Filter, Plus, Truck, ArrowUpDown } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function EquipmentListPage() {
  const { hasPermission } = useAuth();
  const [equipmentList, setEquipmentList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    equipmentApi
      .getEquipmentList({
        search: searchTerm,
        status: selectedStatus || undefined,
      })
      .then((res) => {
        if (isMounted) {
          setEquipmentList(res.data?.data || []);
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [searchTerm, selectedStatus]);

  return (
    <div>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
            Equipment Master Inventory
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Centralized fleet registry across projects, sites, and central equipment pools
          </p>
        </div>

        {hasPermission(PERMISSIONS.EQUIPMENT_CREATE) && (
          <button className="btn btn-primary" title="Register New Equipment Unit">
            <Plus size={16} />
            <span>Register Equipment</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1', minWidth: '240px' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-text-muted)',
              }}
            />
            <input
              type="text"
              placeholder="Search by equipment code, name, or model..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem 0.5rem 2.25rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={16} style={{ color: 'var(--color-text-muted)' }} />
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                outline: 'none',
              }}
            >
              <option value="">All Operational Statuses</option>
              {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Equipment Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Equipment Code</th>
              <th>Equipment Name & Model</th>
              <th>Category & Type</th>
              <th>Ownership</th>
              <th>Current Location</th>
              <th>Status</th>
              <th>Operating Hours</th>
              <th>250h Preventive Threshold</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Loading fleet registry...
                </td>
              </tr>
            ) : equipmentList.length === 0 ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  No equipment records matched the criteria.
                </td>
              </tr>
            ) : (
              equipmentList.map((eq) => {
                const maint = getMaintenanceDisplay(eq.maintenanceSummary);
                return (
                  <tr key={eq.id}>
                    <td>
                      <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{eq.equipmentCode}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{eq.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {eq.manufacturer} {eq.model}
                      </div>
                    </td>
                    <td>
                      <div>{eq.type}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{eq.categoryId}</div>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{eq.ownershipType}</span>
                    </td>
                    <td>
                      <div>{eq.currentLocation?.label || 'Central Pool'}</div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                        Kind: {eq.currentLocation?.kind}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={eq.currentStatus} />
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{eq.latestVerifiedHours?.toLocaleString()} hrs</div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Verified meter</span>
                    </td>
                    <td>
                      <MaintenanceAlert
                        level={maint.alertLevel}
                        hoursRemaining={maint.hoursRemaining}
                      />
                      {maint.nextThreshold && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.125rem' }}>
                          Next: {maint.nextThreshold}h
                        </div>
                      )}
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

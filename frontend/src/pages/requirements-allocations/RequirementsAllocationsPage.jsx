import React, { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { RefreshCw, Plus } from 'lucide-react';
import { RequirementsSection } from './RequirementsSection';
import { AllocationsSection } from './AllocationsSection';

const ALLOCATION_LINK_PARAMS = ['allocationId', 'equipmentId', 'status', 'projectId', 'siteId'];

export function RequirementsAllocationsPage() {
  const { role, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();

  const canReadRequirements = hasPermission(PERMISSIONS.REQUIREMENTS_READ);
  const canReadAllocations = hasPermission(PERMISSIONS.ALLOCATIONS_READ);
  const canCreateRequirement = hasPermission(PERMISSIONS.REQUIREMENTS_CREATE);
  const canRequestAllocation = role === 'PROJECT_MANAGER' && hasPermission(PERMISSIONS.ALLOCATIONS_REQUEST);

  const permittedTabs = [
    ...(canReadRequirements ? ['requirements'] : []),
    ...(canReadAllocations ? ['allocations'] : []),
  ];

  const requestedTab = params.get('tab');
  const hasAllocationContext = ALLOCATION_LINK_PARAMS.some((key) => params.get(key));
  const preferredTab = hasAllocationContext && !params.get('requirementId') ? 'allocations' : 'requirements';
  const activeTab = permittedTabs.includes(requestedTab)
    ? requestedTab
    : permittedTabs.includes(preferredTab)
      ? preferredTab
      : permittedTabs[0];

  const setActiveTab = (tab) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', tab);
      return next;
    });
  };

  const [requirementFormOpen, setRequirementFormOpen] = React.useState(false);
  const [allocationFormOpen, setAllocationFormOpen] = React.useState(false);
  const handledRequirementLink = useRef(null);
  const requirementId = params.get('requirementId');

  useEffect(() => {
    if (
      activeTab === 'allocations' &&
      requirementId &&
      canRequestAllocation &&
      handledRequirementLink.current !== requirementId
    ) {
      handledRequirementLink.current = requirementId;
      setAllocationFormOpen(true);
    }
  }, [activeTab, requirementId, canRequestAllocation]);

  const refreshActiveTab = () => {
    if (activeTab === 'requirements') {
      qc.invalidateQueries({ queryKey: ['requirements'] });
      qc.invalidateQueries({ queryKey: ['requirement-link'] });
    } else {
      qc.invalidateQueries({ queryKey: ['allocations'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    }
  };

  const tabs = [
    ...(canReadRequirements ? [{ value: 'requirements', label: 'Equipment Requirements' }] : []),
    ...(canReadAllocations ? [{ value: 'allocations', label: 'Equipment Allocations' }] : []),
  ];

  if (permittedTabs.length === 0) {
    return (
      <div>
        <PageHeader title="Requirements & Allocations" description="View and manage equipment requirements and allocations." />
        <p role="alert">You do not have permission to view requirements or allocations.</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Requirements & Allocations"
        description="Manage equipment requirements and the allocations that fulfil them."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={refreshActiveTab}>
              <RefreshCw size={15} /> Refresh
            </button>
            {activeTab === 'requirements' && canCreateRequirement && (
              <button type="button" className="btn btn-primary" onClick={() => setRequirementFormOpen(true)}>
                <Plus size={15} /> Create Requirement
              </button>
            )}
            {activeTab === 'allocations' && canRequestAllocation && (
              <button type="button" className="btn btn-primary" onClick={() => setAllocationFormOpen(true)}>
                <Plus size={15} /> Request Allocation
              </button>
            )}
          </>
        }
      />

      <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      <div style={{ display: activeTab === 'requirements' ? 'block' : 'none' }}>
        <RequirementsSection
          active={activeTab === 'requirements'}
          formOpen={requirementFormOpen}
          setFormOpen={setRequirementFormOpen}
        />
      </div>
      <div style={{ display: activeTab === 'allocations' ? 'block' : 'none' }}>
        <AllocationsSection
          active={activeTab === 'allocations'}
          formOpen={allocationFormOpen}
          setFormOpen={setAllocationFormOpen}
        />
      </div>
    </div>
  );
}

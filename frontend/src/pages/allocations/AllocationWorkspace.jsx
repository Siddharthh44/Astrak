import React from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { ProtectedRoute } from '../../auth/ProtectedRoute';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/shadcn/tabs';
import { RequirementListPage } from '../requirements/RequirementListPage';
import { LiveAllocationPage } from './LiveAllocationPage';

export function LegacyRequirementsRoute() {
  const { search, hash } = useLocation();
  const next = new URLSearchParams(search);
  next.set('tab', 'requirements');
  return <Navigate replace to={{ pathname: '/allocations', search: `?${next}`, hash }} />;
}

export function AllocationWorkspace() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const canReadRequirements = hasPermission(PERMISSIONS.REQUIREMENTS_READ);
  const canReadAllocations = hasPermission(PERMISSIONS.ALLOCATIONS_READ);
  if (!canReadRequirements && !canReadAllocations) return <ProtectedRoute requiredPermission={PERMISSIONS.ALLOCATIONS_READ} />;

  const requestedTab = params.get('tab');
  const activeTab = ((requestedTab === 'requirements' && canReadRequirements) || !canReadAllocations)
    ? 'requirements' : 'allocations';
  const selectTab = (tab) => setParams({ tab });

  return (
    <Tabs value={activeTab} onValueChange={selectTab} activationMode="manual">
      <TabsList aria-label="Requirements and allocations" className="workspace-tabs">
        {canReadRequirements && <TabsTrigger value="requirements">Equipment Requirements</TabsTrigger>}
        {canReadAllocations && <TabsTrigger value="allocations">Equipment Allocations</TabsTrigger>}
      </TabsList>
      {canReadRequirements && <TabsContent value="requirements"><RequirementListPage /></TabsContent>}
      {canReadAllocations && <TabsContent value="allocations"><LiveAllocationPage /></TabsContent>}
    </Tabs>
  );
}

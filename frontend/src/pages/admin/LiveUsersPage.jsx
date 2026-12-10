import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { ROLE_LABELS } from '../../utils/constants';
import { useAuth } from '../../auth/useAuth';
import { AccessTools } from './AccessTools';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Drawer } from '../../components/ui/Drawer';
import { Search } from 'lucide-react';

export function LiveUsersPage() {
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const { user } = useAuth();
  const qc = useQueryClient();
  const [edit, setEdit] = useState(null);
  const [message, setMessage] = useState('');

  const users = useQuery({
    queryKey: ['admin', 'users', page, search],
    queryFn: () => apiClient.get('/users', { params: { page, pageSize: 25, ...(search ? { q: search } : {}) } }),
  });

  const rows = users.data?.data?.data || [];
  const meta = users.data?.data?.meta;

  const save = useMutation({
    mutationFn: async () => {
      const original = rows.find((u) => u.id === edit.id);
      const split = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
      const projects = split(edit.projectIds);
      const sites = split(edit.siteIds);
      const changes = {};
      if (edit.fullName !== original.fullName) changes.fullName = edit.fullName;
      if (JSON.stringify([...projects].sort()) !== JSON.stringify([...original.projectIds].sort())) changes.projectIds = projects;
      if (JSON.stringify([...sites].sort()) !== JSON.stringify([...original.siteIds].sort())) changes.siteIds = sites;
      if (Object.keys(changes).length) await apiClient.patch(`/users/${edit.id}`, changes);
      if (edit.role !== original.role) await apiClient.post(`/users/${edit.id}/role`, { role: edit.role, reason: edit.reason });
      if (edit.status !== original.status) await apiClient.post(`/users/${edit.id}/status`, { status: edit.status, reason: edit.reason });
    },
    onSuccess: () => {
      setMessage('User updated.');
      setEdit(null);
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (e) => {
      setMessage(e.response?.data?.error?.message || 'Update failed. Some changes may already have been saved.');
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  const columns = [
    { key: 'fullName', label: 'Full Name', render: (u) => <strong>{u.fullName}</strong> },
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Role', render: (u) => ROLE_LABELS[u.role] || u.role },
    { key: 'status', label: 'Status', render: (u) => <StatusBadge status={u.status} /> },
    { key: 'projectIds', label: 'Projects', align: 'right', render: (u) => u.projectIds.length },
    { key: 'siteIds', label: 'Sites', align: 'right', render: (u) => u.siteIds.length },
    {
      key: 'lastLoginAt',
      label: 'Last Login',
      render: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (u) => (
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setMessage('');
            setEdit({ ...u, projectIds: u.projectIds.join(', '), siteIds: u.siteIds.join(', '), reason: '' });
          }}
        >
          Edit
        </button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="User & Access Administration"
        description="Manage user accounts, canonical roles, and project/site scope assignments."
      />

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(text.trim());
        }}
      >
        <label className="filter-field" style={{ flex: 1 }}>
          Search Users
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name or email…" />
        </label>
        <button type="submit" className="btn btn-secondary btn-sm">
          <Search size={14} /> Search
        </button>
      </form>

      {message && <p role="status" style={{ marginBottom: '0.75rem' }}>{message}</p>}

      <DataTable
        columns={columns}
        rows={rows}
        loading={users.isLoading}
        error={users.error ? 'Unable to load users.' : null}
        onRetry={() => users.refetch()}
        emptyTitle="No users found"
        page={page}
        totalPages={meta?.totalPages || 1}
        total={meta?.total}
        onPageChange={setPage}
      />

      <Drawer
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit ? `Edit ${edit.email}` : 'Edit User'}
      >
        {edit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            <label className="filter-field">
              Full Name *
              <input required value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
            </label>
            <label className="filter-field">
              Project IDs (comma separated)
              <input value={edit.projectIds} onChange={(e) => setEdit({ ...edit, projectIds: e.target.value })} />
            </label>
            <label className="filter-field">
              Site IDs (comma separated)
              <input value={edit.siteIds} onChange={(e) => setEdit({ ...edit, siteIds: e.target.value })} />
            </label>
            <label className="filter-field">
              Role
              <select disabled={edit.id === user.id} value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                {Object.entries(ROLE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              Status
              <select disabled={edit.id === user.id} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                {['ACTIVE', 'SUSPENDED', 'DEACTIVATED', ...(rows.find((u) => u.id === edit.id)?.status === 'INVITED' ? ['INVITED'] : [])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="filter-field">
              Reason for Role or Status Changes
              <input
                value={edit.reason}
                onChange={(e) => setEdit({ ...edit, reason: e.target.value })}
                required={
                  edit.role !== rows.find((u) => u.id === edit.id)?.role ||
                  edit.status !== rows.find((u) => u.id === edit.id)?.status
                }
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Drawer>

      {user?.role === 'ADMINISTRATOR' && (
        <div style={{ marginTop: '1.5rem' }}>
          <AccessTools />
        </div>
      )}
    </div>
  );
}

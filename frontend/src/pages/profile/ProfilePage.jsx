import React, { useEffect, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { ROLE_LABELS, ROLE_DESCRIPTIONS } from '../../utils/constants';
import { authApi } from '../../api/auth.api';

export function ProfilePage() {
  const { user, role, permissions, scope, updateSessionName } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [profile, setProfile] = useState(user);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordBusy, setPasswordBusy] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    let active = true;
    authApi.getProfile().then((res) => {
      if (!active) return;
      const data = res.data?.data;
      setProfile(data || user);
      setFullName(data?.fullName || user?.fullName || '');
    }).catch((error) => {
      if (active) setMessage(error.response?.data?.error?.message || 'Unable to load profile from the server.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId]);

  const save = async (event) => {
    event.preventDefault(); setSaving(true); setMessage('');
    try {
      const res = await authApi.updateProfile({ fullName: fullName.trim() });
      const updated = res.data?.data || { ...profile, fullName: fullName.trim() };
      setProfile(updated);
      setFullName(updated.fullName);
      updateSessionName(updated.fullName);
      setMessage('Profile updated.');
    } catch (error) { setMessage(error.response?.data?.error?.message || 'Unable to update profile.'); }
    finally { setSaving(false); }
  };

  const changePassword = async (event) => {
    event.preventDefault(); setMessage('');
    if (passwords.newPassword !== passwords.confirmPassword) { setMessage('The new passwords do not match.'); return; }
    if (passwords.newPassword.length < 12) { setMessage('The new password must contain at least 12 characters.'); return; }
    setPasswordBusy(true);
    try {
      await authApi.changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setMessage('Password changed. Other active sessions were revoked by the server.');
    } catch (error) { setMessage(error.response?.data?.error?.message || 'Unable to change password.'); }
    finally { setPasswordBusy(false); }
  };

  if (loading) return <section aria-busy="true" className="card">Loading profile…</section>;
  return <div>
    <header style={{ marginBottom: '1.5rem' }}><h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>User Profile & Session Information</h1><p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>Authenticated identity, effective permissions and assigned scope</p></header>
    {message && <p role="status" className="card">{message}</p>}
    <div className="grid-cols-2">
      <section className="card"><div className="card-header"><h2 className="card-title">Account Details</h2><span className="status-badge AVAILABLE">{profile?.status ?? 'Unknown'}</span></div>
        <form onSubmit={save} style={{ display: 'flex', gap: '.5rem', alignItems: 'end', flexWrap: 'wrap' }}><label>Full name<input required maxLength={160} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label><button disabled={saving || !fullName.trim()}>{saving ? 'Saving…' : 'Save name'}</button></form>
        <p><strong>Work email:</strong> {profile?.email}</p><p><strong>Role:</strong> {ROLE_LABELS[role]} ({role})</p><p>{ROLE_DESCRIPTIONS[role]}</p><p><strong>Project scope:</strong> {scope?.projectIds?.length ? `${scope.projectIds.length} assigned` : 'None assigned'}</p><p><strong>Site scope:</strong> {scope?.siteIds?.length ? `${scope.siteIds.length} assigned` : 'None assigned'}</p>
      </section>
      <section className="card"><h2 className="card-title">Change password</h2><form onSubmit={changePassword} style={{ display: 'grid', gap: '.75rem' }}>
        <label>Current password<input type="password" autoComplete="current-password" required value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} /></label>
        <label>New password (12 characters minimum)<input type="password" autoComplete="new-password" minLength={12} required value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} /></label>
        <label>Confirm new password<input type="password" autoComplete="new-password" minLength={12} required value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} /></label>
        <button disabled={passwordBusy}>{passwordBusy ? 'Changing…' : 'Change password'}</button>
      </form><p>Password recovery is unavailable until an approved recovery delivery policy is configured.</p></section>
      <section className="card"><div className="card-header"><h2 className="card-title">Effective Permission Capabilities</h2><span>{permissions?.length || 0} capabilities</span></div><div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: '.375rem' }}>{permissions?.map((p) => <code key={p}>{p}</code>)}</div></section>
    </div>
  </div>;
}

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { notificationsApi } from '../../api/notifications.api';

export function LiveNotificationsPage(){
  const qc=useQueryClient();const [page,setPage]=useState(1),[status,setStatus]=useState('');
  const list=useQuery({queryKey:['notifications','list',page,status],queryFn:()=>notificationsApi.getNotifications({page,pageSize:20,...(status?{status}:{})}),refetchInterval:60000});
  const refresh=()=>qc.invalidateQueries({queryKey:['notifications']});
  const mutation=useMutation({mutationFn:id=>id?notificationsApi.markRead(id):notificationsApi.markAllRead(),onSuccess:refresh});
  const items=list.data?.data?.data||[],meta=list.data?.data?.meta;
  const destination=n=>n.resourceType==='ALLOCATION'?`/allocations?allocationId=${encodeURIComponent(n.resourceId)}`:n.resourceType==='WORK_ORDER'?'/maintenance':n.resourceType==='EQUIPMENT'?'/equipment':null;
  return <div><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><div><h1>Notifications</h1><p>Updates for your assigned work. Notification settings are unavailable pending policy approval.</p></div><button className="btn btn-secondary" disabled={mutation.isPending} onClick={()=>mutation.mutate(null)}>Mark all as read</button></div>
    <label>Status <select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All</option><option value="UNREAD">Unread</option><option value="READ">Read</option></select></label>
    {mutation.error&&<p role="alert">{mutation.error.response?.data?.error?.message||'Unable to update notification.'}</p>}
    {list.isLoading?<p>Loading notifications…</p>:list.error?<p role="alert">Unable to load notifications. Please try again.</p>:!items.length?<p>No notifications found.</p>:items.map(n=><article className="card" key={n.id} style={{marginTop:'1rem',borderLeft:`4px solid ${n.status==='UNREAD'?'var(--color-primary)':'var(--color-border)'}`}}><div style={{display:'flex',justifyContent:'space-between'}}><strong>{n.title}</strong><span>{n.status==='UNREAD'?'Unread':'Read'} · {new Date(n.createdAt).toLocaleString()}</span></div><p>{n.message}</p><div style={{display:'flex',gap:'.75rem'}}>{n.status==='UNREAD'&&<button disabled={mutation.isPending} onClick={()=>mutation.mutate(n.id)}>Mark as read</button>}{destination(n)&&<NavLink to={destination(n)}>View related item</NavLink>}</div></article>)}
    <div style={{marginTop:'1rem'}}><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button> Page {page} of {Math.max(meta?.totalPages||0,1)} <button disabled={page>=(meta?.totalPages||1)} onClick={()=>setPage(page+1)}>Next</button></div>
  </div>;
}

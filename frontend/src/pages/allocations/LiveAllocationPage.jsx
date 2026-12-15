import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { useSearchParams } from 'react-router-dom';

export function LiveAllocationPage() {
  const { role, user, hasPermission } = useAuth(); const qc=useQueryClient();
  const [searchParams] = useSearchParams();
  const selectedId=searchParams.get('allocationId'); const requirementId=searchParams.get('requirementId');
  const [form,setForm]=useState({equipmentId:searchParams.get('equipmentId')||'',projectId:'',siteId:'',plannedDeploymentDate:'',expectedReleaseDate:'',reason:''});
  const requirement=useQuery({queryKey:['requirement-link',requirementId],queryFn:()=>apiClient.get(`/requirements/${encodeURIComponent(requirementId)}`),enabled:!!requirementId});
  useEffect(()=>{const r=requirement.data?.data?.data;if(r)setForm(f=>({...f,projectId:r.projectId,siteId:r.siteId||'',plannedDeploymentDate:r.requiredFrom,expectedReleaseDate:r.requiredThrough||''}));},[requirement.data]);
  const [reasons,setReasons]=useState({}); const [message,setMessage]=useState('');
  const [filters,setFilters]=useState({status:searchParams.get('status')||'',projectId:searchParams.get('projectId')||'',siteId:searchParams.get('siteId')||'',equipmentId:searchParams.get('equipmentId')||'',q:''}); const [searchText,setSearchText]=useState(''); const [page,setPage]=useState(1); const [siteChoices,setSiteChoices]=useState({});
  const rows=useQuery({queryKey:['allocations',filters,page],queryFn:()=>apiClient.get('/allocations',{params:{page,pageSize:20,...Object.fromEntries(Object.entries(filters).filter(([,v])=>v))}})});
  const selected=useQuery({queryKey:['allocations','detail',selectedId],queryFn:()=>apiClient.get(`/allocations/${encodeURIComponent(selectedId)}`),enabled:!!selectedId});
  const projects=useQuery({queryKey:['allocation-projects'],queryFn:()=>apiClient.get('/projects',{params:{pageSize:100}})});
  const sites=useQuery({queryKey:['allocation-sites',form.projectId],queryFn:()=>apiClient.get('/sites',{params:{pageSize:100,projectId:form.projectId}}),enabled:role==='PROJECT_MANAGER'&&!!form.projectId});
  const equipment=useQuery({queryKey:['allocation-equipment'],queryFn:()=>apiClient.get('/equipment',{params:{pageSize:100}})});
  const allSites=useQuery({queryKey:['allocation-all-sites'],queryFn:()=>apiClient.get('/sites',{params:{pageSize:100}})});
  const refresh=()=>{qc.invalidateQueries({queryKey:['allocations']});qc.invalidateQueries({queryKey:['dashboard']})};
  const send = useMutation({
    mutationFn: async () => {
      const response = await apiClient.post('/allocations', {
        ...form,
        requirementId: requirementId || null,
        siteId: form.siteId || null,
        expectedReleaseDate: form.expectedReleaseDate || null,
        responsibleUserIds: [user.id],
      });
      const draft = response.data.data;
      try {
        await apiClient.post(`/allocations/${draft.id}/submit`, { expectedVersion: draft.version });
        return { submitted: true };
      } catch (error) {
        return { submitted: false, draft, error };
      }
    },
    onSuccess: ({ submitted, draft, error }) => {
      setForm(current => ({ ...current, equipmentId: '', plannedDeploymentDate: '', expectedReleaseDate: '', reason: '' }));
      if (submitted) {
        setMessage('Request submitted.');
      } else {
        setFilters(current => ({ ...current, status: 'DRAFT', q: draft.reason, projectId: draft.projectId, siteId: '', equipmentId: '' }));
        setSearchText(draft.reason);
        setPage(1);
        setMessage(`Draft saved. Use Submit draft to retry submission. ${error.response?.data?.error?.message || ''}`.trim());
      }
    },
    onError: error => setMessage(error.response?.data?.error?.message || 'The allocation request could not be saved.'),
  });
  const decide=useMutation({mutationFn:({row,decision})=>apiClient.post(`/allocations/${row.id}/review`,{decision,reason:reasons[row.id].trim(),expectedVersion:row.version}),onSuccess:()=>{setMessage('Decision saved.')},onError:e=>{setMessage(e.response?.status===409?'Allocation changed or conflicts with current availability. Refresh and review before retrying.':e.message?.startsWith('Draft ')?e.message:e.response?.data?.error?.message||e.message);refresh()}});
  const submitDraft=useMutation({mutationFn:row=>apiClient.post(`/allocations/${row.id}/submit`,{expectedVersion:row.version}),onSuccess:()=>{setMessage('Draft submitted.')},onError:e=>{setMessage(e.response?.status===409?'Allocation changed or conflicts with current availability. Refresh and review before retrying.':e.message?.startsWith('Draft ')?e.message:e.response?.data?.error?.message||e.message);refresh()}});
  const editDraft=useMutation({mutationFn:row=>apiClient.patch(`/allocations/${row.id}/draft`,{reason:reasons[row.id].trim()}),onSuccess:()=>{setMessage('Draft updated.')},onError:e=>{setMessage(e.response?.status===409?'Allocation changed or conflicts with current availability. Refresh and review before retrying.':e.message?.startsWith('Draft ')?e.message:e.response?.data?.error?.message||e.message);refresh()}});
  const act=useMutation({mutationFn:({row,action})=>{const reason=reasons[row.id]?.trim();const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const body=action==='schedule'?{allocationDate:today,plannedDeploymentDate:row.plannedDeploymentDate,expectedReleaseDate:row.expectedReleaseDate}:action==='deploy'?{siteId:siteChoices[row.id]||row.siteId}:action==='release'?{releasedAt:new Date().toISOString(),location:{kind:'POOL',projectId:null,siteId:null,label:'Equipment pool'},reason,expectedVersion:row.version}:action==='request-release'||action==='cancel'?{reason}:{};return apiClient.post(`/allocations/${row.id}/${action}`,body)},onSuccess:()=>{setMessage('Allocation updated.')},onError:e=>{setMessage(e.response?.status===409?'Allocation changed or conflicts with current availability. Refresh and review before retrying.':e.message?.startsWith('Draft ')?e.message:e.response?.data?.error?.message||e.message);refresh()}});
  const list=q=>q.data?.data?.data||[];const field=(key,value)=>setForm(f=>({...f,[key]:value,...(key==='projectId'?{siteId:''}:{})}));
  return <div><h1>Equipment allocations</h1><p>Request equipment and review submitted allocations.</p>{message&&<p role="status">{message}</p>}
    {selectedId&&<section className="card"><h2>Related allocation</h2>{selected.isLoading?<p>Loading allocation…</p>:selected.error?<p role="alert">The allocation is unavailable or outside your scope.</p>:<p>{selected.data?.data?.data?.status} · {selected.data?.data?.data?.plannedDeploymentDate} – {selected.data?.data?.data?.expectedReleaseDate||'open ended'} · {selected.data?.data?.data?.reason}</p>}</section>}
    <form onSubmit={e=>{e.preventDefault();setFilters({...filters,q:searchText.trim()});setPage(1)}}><label>Search request reason <input value={searchText} onChange={e=>setSearchText(e.target.value)}/></label><button type="submit">Search</button></form>
    <div className="card"><label>Status <select value={filters.status} onChange={e=>{setFilters({...filters,status:e.target.value});setPage(1)}}><option value="">All</option><option value="PENDING_REVIEW">Pending review</option>{['DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED','RELEASED','REJECTED','CANCELLED'].map(s=><option key={s}>{s}</option>)}</select></label><label> Project <select value={filters.projectId} onChange={e=>{setFilters({...filters,projectId:e.target.value,siteId:''});setPage(1)}}><option value="">All</option>{list(projects).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label> Site <select value={filters.siteId} onChange={e=>{setFilters({...filters,siteId:e.target.value});setPage(1)}}><option value="">All</option>{list(allSites).filter(s=>!filters.projectId||s.projectId===filters.projectId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label> Equipment <select value={filters.equipmentId} onChange={e=>{setFilters({...filters,equipmentId:e.target.value});setPage(1)}}><option value="">All</option>{list(equipment).map(e=><option key={e.id} value={e.id}>{e.equipmentCode} — {e.name}</option>)}</select></label></div>
    {requirementId && <p>Only approved or partially fulfilled requirements can be linked. The backend checks category, specifications, scope and availability.</p>}
    {requirementId && <p>{requirement.isLoading?'Loading linked requirement…':requirement.error?'Linked requirement unavailable.':`Linked requirement: ${requirement.data?.data?.data?.equipmentType}`}</p>}
    {role==='PROJECT_MANAGER'&&hasPermission('allocations.request')&&<form className="card" style={{display:'grid',gap:'.75rem'}} onSubmit={e=>{e.preventDefault();send.mutate()}}><h2>New request</h2>
      <label>Project <select required disabled={!!requirementId} value={form.projectId} onChange={e=>field('projectId',e.target.value)}><option value="">Select project</option>{list(projects).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Site <select disabled={!!requirementId} value={form.siteId} onChange={e=>field('siteId',e.target.value)}><option value="">No site</option>{list(sites).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Equipment <select required value={form.equipmentId} onChange={e=>field('equipmentId',e.target.value)}><option value="">Select equipment</option>{list(equipment).map(x=><option key={x.id} value={x.id}>{x.equipmentCode} — {x.name} ({x.currentStatus})</option>)}</select></label>
      <label>Start date <input required type="date" value={form.plannedDeploymentDate} onChange={e=>field('plannedDeploymentDate',e.target.value)}/></label><label>End date <input type="date" min={form.plannedDeploymentDate} value={form.expectedReleaseDate} onChange={e=>field('expectedReleaseDate',e.target.value)}/></label>
      <label>Reason <input required value={form.reason} onChange={e=>field('reason',e.target.value)}/></label>{(projects.error||sites.error||equipment.error)&&<p role="alert">Unable to load selection data.</p>}<button disabled={send.isPending || (!!requirementId && (requirement.isLoading || !!requirement.error || !['APPROVED','PARTIALLY_FULFILLED'].includes(requirement.data?.data?.data?.status)))}>Submit request</button></form>}
    {rows.isLoading?<p>Loading allocations…</p>:rows.error?<p role="alert">Unable to load allocations.</p>:!list(rows).length?<p>No allocations found.</p>:<div className="table-container"><table className="data-table"><thead><tr><th>Equipment</th><th>Project / site</th><th>Dates</th><th>Status</th><th>Reason</th><th>Decision</th></tr></thead><tbody>{list(rows).map(row=><tr key={row.id}><td>{row.equipmentCode||row.equipmentId}</td><td>{row.projectName||row.projectId}<br/>{row.siteName||row.siteId||'No site'}</td><td>{row.plannedDeploymentDate} – {row.expectedReleaseDate||'open ended'}</td><td>{row.status}</td><td>{row.reason}</td><td>{role==='PROJECT_DIRECTOR'&&hasPermission('allocations.approve')&&['SUBMITTED','UNDER_REVIEW'].includes(row.status)?<><input aria-label="Decision reason" placeholder="Decision reason" value={reasons[row.id]||''} onChange={e=>setReasons({...reasons,[row.id]:e.target.value})}/><button disabled={!reasons[row.id]?.trim()||decide.isPending} onClick={()=>decide.mutate({row,decision:'APPROVE'})}>Approve</button><button disabled={!reasons[row.id]?.trim()||decide.isPending} onClick={()=>decide.mutate({row,decision:'REJECT'})}>Reject</button></>:role==='PROJECT_MANAGER'&&hasPermission('allocations.request')&&row.status==='DRAFT'&&row.requestedById===user.id?<button disabled={submitDraft.isPending} onClick={()=>submitDraft.mutate(row)}>Submit draft</button>:row.decisionReason||'—'}</td></tr>)}</tbody></table></div>}
    {list(rows).map(row=><div className="card" key={`actions-${row.id}`} style={{marginTop:'1rem'}}><strong>{row.equipmentCode||row.equipmentId} — {row.projectName||row.projectId} / {row.siteName||'No site'} — {row.status}</strong><p>Requested by {row.requesterName||row.requestedById}; reviewed by {row.reviewerName||'Not reviewed'}.</p><details><summary>Allocation history</summary>{row.history?.length?row.history.map((h,i)=><p key={i}>{new Date(h.occurredAt).toLocaleString()} — {h.action}{h.reason?`: ${h.reason}`:''}</p>):<p>No history available.</p>}</details>
      {['DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED'].includes(row.status)&&<label>Action reason <input value={reasons[row.id]||''} onChange={e=>setReasons({...reasons,[row.id]:e.target.value})}/></label>}
      {row.status==='DRAFT'&&row.requestedById===user.id&&role==='PROJECT_MANAGER'&&hasPermission('allocations.request')&&<button disabled={editDraft.isPending||!reasons[row.id]?.trim()} onClick={()=>editDraft.mutate(row)}>Update draft reason</button>}
      {row.status==='APPROVED'&&hasPermission('allocations.dispatch')&&<button disabled={act.isPending} onClick={()=>act.mutate({row,action:'schedule'})}>Schedule</button>}
      {row.status==='SCHEDULED'&&hasPermission('allocations.dispatch')&&<button disabled={act.isPending} onClick={()=>act.mutate({row,action:'dispatch'})}>Dispatch</button>}
      {row.status==='DISPATCHED'&&hasPermission('allocations.deploy')&&<><select aria-label="Deployment site" value={siteChoices[row.id]||row.siteId||''} onChange={e=>setSiteChoices({...siteChoices,[row.id]:e.target.value})}><option value="">Select site</option>{list(allSites).filter(s=>s.projectId===row.projectId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><button disabled={act.isPending||!(siteChoices[row.id]||row.siteId)} onClick={()=>act.mutate({row,action:'deploy'})}>Deploy</button></>}
      {row.status==='DEPLOYED'&&hasPermission('allocations.release')&&<button disabled={act.isPending||!reasons[row.id]?.trim()} onClick={()=>act.mutate({row,action:'request-release'})}>Request release</button>}
      {row.status==='RELEASE_REQUESTED'&&hasPermission('allocations.release')&&<button disabled={act.isPending||!reasons[row.id]?.trim()} onClick={()=>act.mutate({row,action:'release'})}>Release to pool</button>}
      {['DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','SCHEDULED'].includes(row.status)&&row.requestedById===user.id&&hasPermission('allocations.request')&&<button disabled={act.isPending||!reasons[row.id]?.trim()} onClick={()=>act.mutate({row,action:'cancel'})}>Cancel</button>}
    </div>)}
    <div><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button> Page {page} of {Math.max(rows.data?.data?.meta?.totalPages||0,1)} <button disabled={page>=(rows.data?.data?.meta?.totalPages||1)} onClick={()=>setPage(page+1)}>Next</button></div>
  </div>;
}

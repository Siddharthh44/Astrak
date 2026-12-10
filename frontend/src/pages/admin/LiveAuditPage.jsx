import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export function LiveAuditPage(){
 const [selected,setSelected]=useState(''); const [page,setPage]=useState(1),[form,setForm]=useState({action:'',actorId:'',resourceType:'',resourceId:'',projectId:'',siteId:'',from:'',to:''}),[filters,setFilters]=useState({});
 const events=useQuery({queryKey:['audit',page,filters],queryFn:()=>apiClient.get('/audit-events',{params:{page,pageSize:25,...filters}})});
 const detail=useQuery({queryKey:['audit-detail',selected],queryFn:()=>apiClient.get(`/audit-events/${selected}`),enabled:!!selected});
 const rows=events.data?.data?.data||[],meta=events.data?.data?.meta;
 return <div><h1>Audit history</h1><p>Events visible within your authorized scope; dates use Asia/Kolkata.</p><form onSubmit={e=>{e.preventDefault();setPage(1);const next=Object.fromEntries(Object.entries(form).filter(([,v])=>v.trim()).map(([k,v])=>[k,v.trim()]));if(next.from)next.from=new Date(`${next.from}T00:00:00+05:30`).toISOString();if(next.to)next.to=new Date(new Date(`${next.to}T00:00:00+05:30`).getTime()+86400000-1).toISOString();setFilters(next)}}>{[['action','Action'],['actorId','User ID'],['resourceType','Resource type'],['resourceId','Resource ID'],['projectId','Project ID'],['siteId','Site ID'],['from','From'],['to','Through']].map(([key,label])=><label key={key}>{label} <input type={key==='from'||key==='to'?'date':'text'} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}<button>Search</button></form>
 {events.isLoading?<p>Loading audit history…</p>:events.error?<p role="alert">Unable to load audit history.</p>:!rows.length?<p>No audit events found.</p>:<div className="table-container"><table className="data-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th></tr></thead><tbody>{rows.map(e=><tr key={e.id}><td>{new Date(e.occurredAt).toLocaleString()}</td><td>{e.actorId||e.actorType}</td><td><button onClick={()=>setSelected(e.id)}>{e.action}</button></td><td>{e.resourceType} {e.resourceId||''}</td><td>{e.outcome||'—'}</td></tr>)}</tbody></table></div>}
 {selected&&(detail.isLoading?<p>Loading audit event�</p>:detail.error?<p role="alert">Audit event unavailable.</p>:<pre className="card" style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(detail.data?.data?.data,null,2)}</pre>)}
 <button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button> Page {page} of {Math.max(meta?.totalPages||0,1)} <button disabled={page>=(meta?.totalPages||1)} onClick={()=>setPage(page+1)}>Next</button></div>;
}

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';

export function RegistryManagement({ kind, onSaved }) {
  const site = kind === 'site'; const { hasPermission } = useAuth(); const qc = useQueryClient();
  const [selected, setSelected] = useState(''); const [form, setForm] = useState({ code:'', name:'', location:'', status:site?'ACTIVE':'PLANNED', projectId:'' });
  const list = useQuery({ queryKey:['registry',kind], queryFn:()=>apiClient.get(site?'/sites':'/projects',{params:{pageSize:100}}) });
  const projects = useQuery({ queryKey:['registry','projects'], queryFn:()=>apiClient.get('/projects',{params:{pageSize:100}}), enabled:site });
  const rows = list.data?.data?.data ?? [];
  const save = useMutation({mutationFn:()=> { const body={code:form.code,name:form.name,location:form.location||null,status:form.status}; return selected ? apiClient.patch(`${site?'/sites':'/projects'}/${selected}`,body) : apiClient.post(site?`/projects/${form.projectId}/sites`:'/projects',body); }, onSuccess:()=>{qc.invalidateQueries({queryKey:['registry']}); onSaved?.(); setSelected(''); setForm({code:'',name:'',location:'',status:site?'ACTIVE':'PLANNED',projectId:''});}});
  if(!hasPermission(site?'sites.manage':'projects.manage')) return null;
  return <section className="card" style={{marginTop:'1rem'}}><h2>Manage {site?'sites':'projects'}</h2><label>Edit existing <select value={selected} onChange={e=>{const row=rows.find(r=>r.id===e.target.value);setSelected(e.target.value);setForm(row?{code:row.code,name:row.name,location:row.location||'',status:row.status,projectId:row.projectId||''}:{code:'',name:'',location:'',status:site?'ACTIVE':'PLANNED',projectId:''});}}><option value="">Create new</option>{rows.map(r=><option key={r.id} value={r.id}>{r.code} — {r.name}</option>)}</select></label>
  <form onSubmit={e=>{e.preventDefault();save.mutate()}} style={{display:'flex',flexWrap:'wrap',gap:'.5rem',marginTop:'.75rem'}}>{site&&!selected&&<select required value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value})}><option value="">Select project</option>{(projects.data?.data?.data||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}<input required placeholder="Code" value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/><input required placeholder="Name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><input placeholder="Location" value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/><select aria-label="Status" value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{(site?['ACTIVE','INACTIVE','CLOSED']:['PLANNED','ACTIVE','ON_HOLD','COMPLETED','CANCELLED']).map(x=><option key={x}>{x}</option>)}</select><button className="btn btn-primary" disabled={save.isPending}>Save</button></form>{(list.error||projects.error||save.error)&&<p role="alert">{save.error?.response?.data?.error?.message||'Unable to load or save registry data.'}</p>}</section>;
}

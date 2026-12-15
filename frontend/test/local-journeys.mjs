import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.env.ASTRAK_BROWSER_ORIGIN || 'http://127.0.0.1:5188');
assert.equal(origin.hostname, '127.0.0.1', 'Run mutable journeys against a disposable loopback fixture.');
const base = origin.origin;
const {passwords}=JSON.parse(await readFile(process.env.ASTRAK_BROWSER_CREDENTIALS, 'utf8'));
const browser=await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});
const run='AUDIT-'+randomUUID().slice(0,8);
const evidence=[];
const use=async role=>{
 const ctx=await browser.newContext();
 const p=await ctx.newPage();
 p.setDefaultTimeout(18000);
 await p.goto(base+'/login');
 const email=role+'@example.test';
 await p.locator('input[type=email]').fill(email);
 await p.locator('input[type=password]').fill(passwords[email]);
 await p.getByRole('button',{name:'Sign In to Astrak'}).click();
 await p.waitForURL('**/dashboard');
 return p;
};
function api(p,path){
 return p.evaluate(async path=>{
   const r=await fetch('/api/v1'+path);
   if(!r.ok)throw new Error('Expected scoped API read: '+r.status);
   return (await r.json()).data;
 },path);
}
async function write(p,path,method,action,expected=200){
 const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1'+path&&r.request().method()===method);
 await action();
 const r=await response;
 const body=await r.json();
 assert.equal(r.status(),expected,JSON.stringify(body.error));
 return body.data;
}
try {
 const [admin,manager,supervisor,engineer,director]=await Promise.all(['admin','manager','supervisor','engineer','director'].map(use));
 const [managerProjects, supervisorSites, engineerSites]=await Promise.all([api(manager,'/projects'),api(supervisor,'/sites'),api(engineer,'/sites')]);
 const site=supervisorSites.find(s=>managerProjects.some(p=>p.id===s.projectId)&&engineerSites.some(e=>e.id===s.id));
 assert.ok(site,'Synthetic scope intersection');
 await admin.goto(base+'/equipment');
 await admin.getByRole('button',{name:'Register Equipment'}).click();
 await admin.getByPlaceholder('Equipment code',{exact:true}).fill(run);
 await admin.getByPlaceholder('Equipment name',{exact:true}).fill(run+' equipment');
 await admin.getByPlaceholder('Equipment type',{exact:true}).fill(run+' demand');
 const createForm=admin.locator('form').filter({has:admin.getByRole('button',{name:'Save Equipment'})});
 await createForm.getByRole('combobox',{name:/^Project/}).selectOption(site.projectId);
 await createForm.getByRole('combobox',{name:/^Site/}).selectOption(site.id);
 const asset=await write(admin,'/equipment','POST',()=>createForm.getByRole('button',{name:'Save Equipment'}).click(),201);
 await admin.getByPlaceholder(/Search by equipment/).fill(run);
 const row=admin.getByRole('row').filter({hasText:run+' equipment'});
 await row.getByRole('button',{name:'Edit',exact:true}).click();
 await admin.getByPlaceholder('Equipment name',{exact:true}).fill(run+' edited');
 await write(admin,'/equipment/'+asset.id,'PATCH',()=>createForm.getByRole('button',{name:'Save Equipment'}).click());
 await admin.reload();
 await admin.getByPlaceholder(/Search by equipment/).fill(run);
 await admin.getByRole('row').filter({hasText:run+' edited'}).filter({has:admin.getByRole('button',{name:'Edit',exact:true})}).waitFor();
 assert.equal((await api(engineer,'/equipment/'+asset.id)).name,run+' edited');
 evidence.push('Equipment created and edited in the browser, then verified after reload and independently as Engineer');
 await admin.goto(base+'/equipment?equipmentId='+asset.id);
 await admin.getByRole('heading',{name:run+' — '+run+' edited'}).waitFor();
 const dialog=admin.getByRole('dialog');
 await dialog.getByLabel('Reason',{exact:true}).fill('Synthetic status acceptance');
 await dialog.getByRole('combobox',{name:/^New status/}).selectOption('IDLE');
 await write(admin,'/equipment/'+asset.id+'/status-transitions','POST',()=>dialog.getByRole('button',{name:'Save status'}).click());
 assert.equal((await api(engineer,'/equipment/'+asset.id)).currentStatus,'IDLE');
 await dialog.getByLabel('Reason',{exact:true}).fill('Synthetic status reset');
 await dialog.getByRole('combobox',{name:/^New status/}).selectOption('AVAILABLE');
 await write(admin,'/equipment/'+asset.id+'/status-transitions','POST',()=>dialog.getByRole('button',{name:'Save status'}).click());
 evidence.push('Equipment moved to Idle and returned to Available with the live version');

 await supervisor.goto(base+'/operating-hours?equipmentId='+asset.id);
 await supervisor.getByRole('button',{name:'Submit Reading',exact:true}).click();
 const readingForm=supervisor.locator('form').filter({has:supervisor.getByRole('button',{name:'Submit Reading',exact:true})});
 await readingForm.locator('input[type=number]').fill('42');
 await readingForm.locator('textarea').fill(run+' supervisor reading');
 const reading=await write(supervisor,'/equipment/'+asset.id+'/hour-readings','POST',()=>readingForm.getByRole('button',{name:'Submit Reading',exact:true}).click(),201);
 assert.equal((await api(engineer,'/equipment/'+asset.id)).latestVerifiedHours,null);
 await engineer.goto(base+'/operating-hours?equipmentId='+asset.id);
 await write(engineer,'/hour-readings/'+reading.id+'/verify','POST',()=>engineer.getByRole('button',{name:'Verify',exact:true}).click());
 assert.equal((await api(supervisor,'/equipment/'+asset.id)).latestVerifiedHours,42);
 evidence.push('Supervisor submitted hours, Engineer verified, and only verification changed official hours');

 await manager.goto(base+'/requirements');
 const form=manager.locator('form').filter({has:manager.getByRole('button',{name:'Create draft',exact:true})});
 await form.getByRole('combobox',{name:/^Project/}).selectOption(site.projectId);
 await form.getByRole('combobox',{name:/^Site/}).selectOption(site.id);
 await form.getByLabel('Equipment type',{exact:true}).fill(run+' demand');
 const businessDay=new Date(Date.now()+19800000).toISOString().slice(0,10);
 await form.getByLabel('Required from',{exact:true}).fill(businessDay);
 await form.getByLabel('Justification',{exact:true}).fill(run+' synthetic demand');
 const requirement=await write(manager,'/requirements','POST',()=>form.getByRole('button',{name:'Create draft',exact:true}).click(),201);
 const reqRow=manager.getByRole('row').filter({hasText:run+' demand'});
 await write(manager,'/requirements/'+requirement.id+'/submit','POST',()=>reqRow.getByRole('button',{name:'Submit',exact:true}).click());
 await director.goto(base+'/requirements');
 const review=director.getByRole('row').filter({hasText:run+' demand'});
 await review.getByRole('textbox',{name:'Review reason for '+run+' demand'}).fill('Synthetic approval');
 await write(director,'/requirements/'+requirement.id+'/review','POST',()=>review.getByRole('button',{name:'Save decision'}).click());
 assert.equal((await api(manager,'/requirements/'+requirement.id)).status,'APPROVED');
 evidence.push('Manager created and submitted requirement and Director approved it in a separate browser session');

 await manager.goto(base+'/allocations?requirementId='+requirement.id);
 const allocationForm=manager.locator('form').filter({has:manager.getByRole('button',{name:'Submit request'})});
 await allocationForm.getByRole('combobox',{name:/^Equipment/}).selectOption(asset.id);
 await allocationForm.getByLabel('Reason',{exact:true}).fill(run+' linked allocation');
 const allocation=await write(manager,'/allocations','POST',()=>allocationForm.getByRole('button',{name:'Submit request'}).click(),201);
 await manager.getByText('Request submitted.',{exact:true}).waitFor();
 await director.goto(base+'/allocations?equipmentId='+asset.id);
 const allocRow=director.getByRole('row').filter({hasText:run+' linked allocation'});
 await allocRow.getByLabel('Decision reason').fill('Synthetic allocation approval');
 await write(director,'/allocations/'+allocation.id+'/review','POST',()=>allocRow.getByRole('button',{name:'Approve',exact:true}).click());
 await manager.reload();
 await manager.getByText(run+' linked allocation',{exact:true}).waitFor();
 const card=manager.locator('.card').filter({hasText:run}).filter({has:manager.getByRole('button',{name:'Schedule',exact:true})});
 await write(manager,'/allocations/'+allocation.id+'/schedule','POST',()=>card.getByRole('button',{name:'Schedule',exact:true}).click());
 await write(manager,'/allocations/'+allocation.id+'/dispatch','POST',()=>manager.getByRole('button',{name:'Dispatch',exact:true}).click());
 await write(manager,'/allocations/'+allocation.id+'/deploy','POST',()=>manager.getByRole('button',{name:'Deploy',exact:true}).click());
 assert.equal((await api(supervisor,'/equipment/'+asset.id)).currentStatus,'IN_USE');
 const release=manager.locator('.card').filter({has:manager.getByRole('button',{name:'Request release',exact:true})});
 await release.getByLabel('Action reason').fill(run+' release');
 await write(manager,'/allocations/'+allocation.id+'/request-release','POST',()=>release.getByRole('button',{name:'Request release',exact:true}).click());
 await write(manager,'/allocations/'+allocation.id+'/release','POST',()=>manager.getByRole('button',{name:'Release to pool',exact:true}).click());
 assert.equal((await api(admin,'/equipment/'+asset.id)).currentStatus,'AVAILABLE');
 assert.equal((await api(manager,'/allocations/'+allocation.id)).status,'RELEASED');
 evidence.push('Linked allocation requested, approved, scheduled, dispatched, deployed, and released. Equipment state agreed across roles');
} catch(error) {
 console.error(error.message);
 process.exitCode=1;
} finally {
 console.log(JSON.stringify(evidence));
 if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify({ evidence }, null, 2));
 await browser.close();
}

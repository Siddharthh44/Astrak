import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { connectReview } from './review-target.js';
import { hostedOrigin as base, hostedSession } from './hosted-review-client.js';
import { admins, directors, managers, supervisors, engineers, projects, demoCredentials } from './review-fixtures.js';

assert.match(base, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/, 'Use an unpromoted review candidate.');
const {db} = await connectReview('runtime');
const {passwords} = await demoCredentials();
const actors={admin:admins[0],director:directors[0],manager:managers[0],supervisor:supervisors[0],engineer:engineers[0]};
const scope = projects[0];
const cleanup = await hostedSession(actors.admin, passwords);
const browser=await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});
const run='CLOSURE-'+randomUUID().slice(0,8);
const evidence=[];
let fixtureId;
const use=async role=>{
 const ctx=await browser.newContext();
 const p=await ctx.newPage();
 p.setDefaultTimeout(60000);
 await p.goto(base+'/login');
 const {email,id}=actors[role];
 await p.locator('input[type=email]').fill(email);
 await p.locator('input[type=password]').fill(passwords[email]);
 await p.getByRole('button',{name:'Sign In to Astrak'}).click();
 await p.waitForURL('**/dashboard');
 assert.equal((await api(p,'/auth/session')).user.id,id);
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
 const site=scope.sites[0];
 assert.equal((await db.site.findUniqueOrThrow({where:{id:site.id}})).projectId, scope.project.id);
 await admin.goto(base+'/equipment');
 await admin.getByRole('button',{name:'Register Equipment'}).click();
 await admin.getByPlaceholder('Equipment code',{exact:true}).fill(run);
 await admin.getByPlaceholder('Equipment name',{exact:true}).fill(run+' equipment');
 await admin.getByPlaceholder('Equipment type',{exact:true}).fill(run+' demand');
 const createForm=admin.locator('form').filter({has:admin.getByRole('button',{name:'Save Equipment'})});
 await createForm.getByRole('combobox',{name:/^Project/}).selectOption(site.projectId);
 await createForm.getByRole('combobox',{name:/^Site/}).selectOption(site.id);
 const asset=await write(admin,'/equipment','POST',()=>createForm.getByRole('button',{name:'Save Equipment'}).click(),201);
 fixtureId=asset.id;
 assert.equal((await db.equipment.findUniqueOrThrow({where:{id:asset.id}})).equipmentCode,run);
 await admin.getByPlaceholder(/Search by equipment/).fill(run);
 const row=admin.getByRole('row').filter({hasText:run+' equipment'});
 await row.getByRole('button',{name:'Edit',exact:true}).click();
 await admin.getByPlaceholder('Equipment name',{exact:true}).fill(run+' edited');
 await write(admin,'/equipment/'+asset.id,'PATCH',()=>createForm.getByRole('button',{name:'Save Equipment'}).click());
 await admin.reload();
 await admin.getByPlaceholder(/Search by equipment/).fill(run);
 await admin.getByRole('row').filter({hasText:run+' edited'}).filter({has:admin.getByRole('button',{name:'Edit',exact:true})}).waitFor();
 assert.equal((await api(engineer,'/equipment/'+asset.id)).name,run+' edited');
 assert.equal((await db.equipment.findUniqueOrThrow({where:{id:asset.id}})).name,run+' edited');
 evidence.push('Equipment created and edited in the browser, then verified after reload and independently as Engineer');
 await admin.goto(base+'/equipment?equipmentId='+asset.id);
 await admin.getByRole('heading',{name:run+' — '+run+' edited'}).waitFor();
 const dialog=admin.getByRole('dialog');
 await dialog.getByRole('combobox',{name:/Assigned Category/}).selectOption({index:1});
 const assignment = await write(admin,'/equipment/'+asset.id,'PATCH',()=>dialog.getByRole('button',{name:'Save Category',exact:true}).click());
 assert.equal((await db.equipment.findUniqueOrThrow({where:{id:asset.id}})).categoryId,assignment.categoryId);
 await dialog.getByRole('tab',{name:'Availability'}).click();
 const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
 await dialog.getByLabel('From',{exact:true}).fill(day);
 await dialog.getByLabel('Through',{exact:true}).fill(day);
 const report = admin.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/availability'));
 await dialog.getByRole('button',{name:'Check Availability'}).click();
 assert.equal((await report).status(),200);
 await dialog.getByText('Availability Result',{exact:true}).waitFor();
 await dialog.getByRole('tab',{name:/Timeline/}).click();
 await dialog.getByRole('tab',{name:'Overview'}).click();
 evidence.push('Category assignment persisted in Neon. Overview, availability date filters and timeline activated in the hosted drawer.');
 await dialog.getByLabel('Reason',{exact:true}).fill('Synthetic status acceptance');
 await dialog.getByRole('combobox',{name:/^New status/}).selectOption('IDLE');
 await write(admin,'/equipment/'+asset.id+'/status-transitions','POST',()=>dialog.getByRole('button',{name:'Save status'}).click());
 assert.equal((await api(engineer,'/equipment/'+asset.id)).currentStatus,'IDLE');
 await dialog.getByLabel('Reason',{exact:true}).fill('Synthetic status reset');
 await dialog.getByRole('combobox',{name:/^New status/}).selectOption('AVAILABLE');
 await write(admin,'/equipment/'+asset.id+'/status-transitions','POST',()=>dialog.getByRole('button',{name:'Save status'}).click());
 evidence.push('Equipment moved to Idle and returned to Available with the live version');

 console.log('Opening the hosted reading form for the synthetic asset.');
 assert.equal((await api(supervisor,'/equipment/'+asset.id)).id, asset.id);
 await supervisor.goto(base+'/operating-hours?equipmentId='+asset.id);
 await supervisor.locator('select').filter({has:supervisor.locator('option[value="'+asset.id+'"]')}).first().waitFor();
 await supervisor.getByRole('button',{name:'Submit Reading',exact:true}).click();
 const readingForm=supervisor.locator('form').filter({has:supervisor.getByRole('button',{name:'Submit Reading',exact:true})});
 await readingForm.locator('input[type=number]').fill('42');
 await readingForm.locator('textarea').fill(run+' supervisor reading');
 const reading=await write(supervisor,'/equipment/'+asset.id+'/hour-readings','POST',()=>readingForm.getByRole('button',{name:'Submit Reading',exact:true}).click(),201);
 assert.equal((await api(engineer,'/equipment/'+asset.id)).latestVerifiedHours,null);
 await engineer.goto(base+'/operating-hours?equipmentId='+asset.id);
 await write(engineer,'/hour-readings/'+reading.id+'/verify','POST',()=>engineer.getByRole('button',{name:'Verify',exact:true}).click());
 assert.equal((await api(supervisor,'/equipment/'+asset.id)).latestVerifiedHours,42);
 assert.equal(Number((await db.equipment.findUniqueOrThrow({where:{id:asset.id}})).latestVerifiedHours),42);
 evidence.push('Supervisor submitted hours, Engineer verified, and only verification changed official hours');

 await manager.goto(base+'/requirements');
 const form=manager.locator('form').filter({has:manager.getByRole('button',{name:'Create draft',exact:true})});
 await form.getByRole('combobox',{name:/^Project/}).selectOption(site.projectId);
 await form.getByRole('combobox',{name:/^Site/}).selectOption(site.id);
 await form.getByLabel('Equipment type',{exact:true}).fill(run+' demand');
 await form.getByRole('combobox',{name:/^Category/}).selectOption(assignment.categoryId);
 const businessDay=new Date(Date.now()+19800000).toISOString().slice(0,10);
 await form.getByLabel('Required from',{exact:true}).fill(businessDay);
 await form.locator('textarea').last().fill(run+' synthetic demand');
 const requirement=await write(manager,'/requirements','POST',()=>form.getByRole('button',{name:'Create draft',exact:true}).click(),201);
 const reqRow=manager.getByRole('row').filter({hasText:run+' demand'});
 await reqRow.getByRole('button',{name:'Edit',exact:true}).click();
 await manager.locator('form').filter({has:manager.getByRole('button',{name:'Save draft changes',exact:true})}).locator('textarea').last().fill(run+' edited demand');
 await write(manager,'/requirements/'+requirement.id,'PATCH',()=>manager.getByRole('button',{name:'Save draft changes'}).click());
 assert.ok((await db.requirement.findUniqueOrThrow({where:{id:requirement.id}})).justification.endsWith('edited demand'));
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
 assert.equal((await db.allocation.findUniqueOrThrow({where:{id:allocation.id}})).status,'RELEASED');
 evidence.push('Linked allocation requested, approved, scheduled, dispatched, deployed, and released. Equipment state agreed across roles');
 await admin.goto(base+'/equipment?equipmentId='+asset.id);
 const retire=admin.getByRole('dialog');
 await retire.getByText('Decommission equipment',{exact:true}).click();
 const confirm=retire.getByRole('button',{name:'Confirm decommission'});
 assert.ok(await confirm.isDisabled());
 await retire.getByLabel('Reason',{exact:true}).fill('Retire disposable closure browser fixture.');
 await retire.getByLabel('Type '+run+' to confirm').fill(run);
 await write(admin,'/equipment/'+asset.id+'/decommission','POST',()=>confirm.click());
 assert.equal((await db.equipment.findUniqueOrThrow({where:{id:asset.id}})).currentStatus,'DECOMMISSIONED');
 evidence.push('Dedicated disposable equipment decommissioned through the hosted drawer after confirmation.');
} catch(error) {
 console.error(error.message);
 process.exitCode=1;
} finally {
 if(fixtureId){
  const asset=await db.equipment.findUnique({where:{id:fixtureId}});
  if (asset?.equipmentCode===run && ['AVAILABLE','IDLE','UNDER_INSPECTION'].includes(asset.currentStatus)) {
   const result=await cleanup.call('/equipment/'+fixtureId+'/decommission',{method:'POST',body:{effectiveAt:new Date().toISOString(),confirmationCode:run,reason:'Retire disposable closure fixture.'}});
   console.log('Closure fixture cleanup status',result.status);
  }
 }
 console.log(JSON.stringify(evidence));
 if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify({ evidence }, null, 2));
 await browser.close();
 await db.$disconnect();
}

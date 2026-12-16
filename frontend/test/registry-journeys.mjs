import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.env.ASTRAK_BROWSER_ORIGIN || 'http://127.0.0.1:5188');
assert.equal(origin.hostname, '127.0.0.1', 'Run mutable journeys against a disposable loopback fixture.');
const base = origin.origin;
const {passwords}=JSON.parse(await readFile(process.env.ASTRAK_BROWSER_CREDENTIALS, 'utf8'));
const browser=await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});
const code='QA-'+randomUUID().slice(0,8);
const evidence=[];
const use=async (role, password)=>{
 const page=await browser.newPage();
 await page.goto(base+'/login');
 await page.locator('input[type=email]').fill(role+'@example.test');
 await page.locator('input[type=password]').fill(password??passwords[role+'@example.test']);
 await page.getByRole('button',{name:'Sign In to Astrak'}).click();
 await page.waitForURL('**/dashboard');
 return page;
};
const api=(page,path)=>page.evaluate(async path=>(await (await fetch('/api/v1'+path)).json()).data,path);
async function write(page,path,method,click,status=200){
 const waiter=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1'+path && r.request().method()===method);
 await click();
 const response=await waiter;
 const responseBody=await response.json().catch(()=>null);
 assert.equal(response.status(),status,JSON.stringify(responseBody?.error));
 return responseBody?.data;
}
async function check(label, fn) {
 try {await fn(); evidence.push(label); console.log(label);}
 catch(error){process.exitCode=1;console.error(label, error.message);}
}
try{
 const [admin,engineer,supervisor,director]=await Promise.all(['admin','engineer','supervisor','director'].map(r=>use(r)));
 const [eSites,sSites]=await Promise.all([api(engineer,'/sites'),api(supervisor,'/sites')]);
 const scopedSite=sSites.find(site=>eSites.some(e=>e.id===site.id));
 assert.ok(scopedSite);
 let addedSite, project;
 await check('Project and site create/edit through browser with selector and fleet drill-down reconciliation', async()=>{
  await admin.goto(base+'/projects');
  const form=admin.locator('form').filter({has:admin.getByPlaceholder('Code',{exact:true})});
  await form.getByPlaceholder('Code',{exact:true}).fill(code);
  await form.getByPlaceholder('Name',{exact:true}).fill(code+' infrastructure');
  project=await write(admin,'/projects','POST',()=>form.getByRole('button',{name:'Save',exact:true}).click(),201);
  const selector=admin.getByRole('combobox',{name:/^Edit existing/});
  await selector.selectOption(project.id);
  await form.getByPlaceholder('Name',{exact:true}).fill(code+' updated infrastructure');
  await write(admin,'/projects/'+project.id,'PATCH',()=>form.getByRole('button',{name:'Save',exact:true}).click());
  const projectCard=admin.locator('.card').filter({has:admin.getByRole('heading',{name:code+' updated infrastructure'})});
  await projectCard.getByRole('link',{name:'Sites',exact:true}).click();
  const siteForm=admin.locator('form').filter({has:admin.getByPlaceholder('Code',{exact:true})});
  await siteForm.locator('select').first().selectOption(project.id);
  await siteForm.getByPlaceholder('Code',{exact:true}).fill(code+'-S');
  await siteForm.getByPlaceholder('Name',{exact:true}).fill(code+' site');
  const site=await write(admin,'/projects/'+project.id+'/sites','POST',()=>siteForm.getByRole('button',{name:'Save',exact:true}).click(),201);
  const siteSelector=admin.getByRole('combobox',{name:/^Edit existing/});
  await siteSelector.selectOption(site.id);
  await siteForm.getByPlaceholder('Name',{exact:true}).fill(code+' updated site');
  await write(admin,'/sites/'+site.id,'PATCH',()=>siteForm.getByRole('button',{name:'Save',exact:true}).click());
  await siteSelector.selectOption('');
  await siteForm.locator('select').first().selectOption(scopedSite.projectId);
  await siteForm.getByPlaceholder('Code',{exact:true}).fill(code+'-Y');
  await siteForm.getByPlaceholder('Name',{exact:true}).fill(code+' movement yard');
  addedSite=await write(admin,'/projects/'+scopedSite.projectId+'/sites','POST',()=>siteForm.getByRole('button',{name:'Save',exact:true}).click(),201);
  const row=admin.getByRole('row').filter({hasText:code+' updated site'});
  await row.getByRole('link',{name:'Site equipment'}).click();
  assert.ok(new URL(admin.url()).searchParams.get('siteId')===site.id);
 });

 async function equipment(suffix) {
  await admin.goto(base+'/equipment');
  await admin.getByRole('button',{name:'Register Equipment'}).click();
  const form=admin.locator('form').filter({has:admin.getByRole('button',{name:'Save Equipment',exact:true})});
  await form.getByLabel('Equipment code',{exact:true}).fill(code+'-'+suffix);
  await form.getByLabel('Equipment name',{exact:true}).fill(code+' '+suffix);
  await form.getByRole('combobox',{name:/^Project/}).selectOption(scopedSite.projectId);
  await form.getByRole('combobox',{name:/^Site/}).selectOption(scopedSite.id);
  return write(admin,'/equipment','POST',()=>form.getByRole('button',{name:'Save Equipment',exact:true}).click(),201);
 }
 await check('Independent movement request, approval, dispatch and receipt through browser',async()=>{
  assert.ok(addedSite);
  const asset=await equipment('transfer');
  await admin.goto(base+'/movements');
  await admin.getByRole('button',{name:'Request Movement',exact:true}).click();
  const dialog=admin.getByRole('dialog');
  async function choose(label, text) {
   await dialog.getByRole('combobox', {name:label, exact:true}).click();
   await admin.getByRole('combobox', {name:`Search ${label.toLowerCase()}`, exact:true}).fill(text);
   await admin.getByRole('option', {name:new RegExp(text, 'i')}).first().click();
  }
  const project = (await api(admin, '/projects')).find(row => row.id === scopedSite.projectId);
  await choose('Equipment', asset.equipmentCode);
  await choose('Destination project', project.code);
  await choose('Destination site', addedSite.code);
  await dialog.getByRole('textbox',{name:/Reason/i}).fill(code+' synthetic move');
  const move=await write(admin,'/movements','POST',()=>dialog.getByRole('button',{name:/Request Movement|Submit request/i}).click(),201);
  await director.goto(base+'/movements');
  const row=director.getByRole('row').filter({hasText:code+'-transfer'});
  for(const [label,path] of [['Approve','approve'],['Dispatch','dispatch'],['Receive','receive']]){
   await write(director,'/movements/'+move.id+'/'+path,'POST',()=>row.getByRole('button',{name:label,exact:true}).click());
  }
  assert.equal((await api(admin,'/equipment/'+asset.id)).currentSiteId,addedSite.id);
 });

 await check('Breakdown reporting creates a corrective work order and sets the equipment safety state',async()=>{
  const asset=await equipment('repair');
  await supervisor.goto(base+'/repairs');
  await supervisor.getByRole('button',{name:'Report Breakdown',exact:true}).click();
  const drawer=supervisor.getByRole('dialog');
  await drawer.getByRole('combobox',{name:/Equipment/}).selectOption(asset.id);
  await drawer.getByRole('textbox',{name:/Description/}).fill(code+' synthetic fault');
  await drawer.getByRole('combobox',{name:/Severity/}).selectOption('HIGH');
  await drawer.getByRole('textbox',{name:/Safety Implications/}).fill('Synthetic machine must stay stopped.');
  const breakdown=await write(supervisor,'/breakdowns','POST',()=>drawer.getByRole('button',{name:'Report Breakdown',exact:true}).click(),201);
  assert.equal((await api(engineer,'/equipment/'+asset.id)).currentStatus,'UNDER_REPAIR');
  await engineer.goto(base+'/repairs');
  await engineer.getByRole('row').filter({hasText:code+' synthetic fault'}).click();
  const linked=engineer.getByRole('dialog');
  assert.ok((await linked.innerText()).includes('Work order'));
  assert.ok(breakdown.id);
 });

 await check('Browser invitation, acceptance, scoped session and revocation on suspension',async()=>{
  await admin.goto(base+'/admin/users');
  const form=admin.locator('form').filter({has:admin.getByRole('heading',{name:'Invite user',exact:true})});
  const alias='audit-'+randomUUID().slice(0,10);
  const email=alias+'@example.test';
  await form.getByPlaceholder('Email',{exact:true}).fill(email);
  await form.getByPlaceholder('Full name',{exact:true}).fill(code+' synthetic invited user');
  await form.locator('select').first().selectOption('MANAGEMENT');
  await form.getByRole('listbox',{name:/^Projects/}).selectOption(scopedSite.projectId);
  await write(admin,'/auth/invitations','POST',()=>form.getByRole('button',{name:'Create invitation',exact:true}).click(),201);
  const token=await admin.locator('[role=status]').filter({hasText:'One-time invitation token'}).locator('code').innerText();
  const invite=await browser.newPage();
  await invite.goto(base+'/accept-invitation');
  const generated=randomUUID()+randomUUID();
  await invite.getByRole('textbox',{name:'Invitation token'}).fill(token);
  await invite.locator('input[type=password]').fill(generated);
  await invite.getByRole('button',{name:/Accept/}).click();
  await invite.getByText(/accepted/i).waitFor();
  const userPage=await use(alias,generated);
  await admin.getByPlaceholder(/Search/).fill(email);
  await admin.getByRole('button',{name:'Search',exact:true}).click();
  const row=admin.getByRole('row').filter({hasText:email});
  const selected=(await api(admin,'/users?q='+encodeURIComponent(email)))[0];
  await row.getByRole('button',{name:'Edit',exact:true}).click();
  const dialog=admin.getByRole('dialog');
  await dialog.getByRole('combobox',{name:/^Status/}).selectOption('SUSPENDED');
  await dialog.getByRole('textbox',{name:/Reason/}).fill('Close the synthetic browser audit account.');
  await write(admin,'/users/'+selected.id+'/status','POST',()=>dialog.getByRole('button',{name:'Save Changes',exact:true}).click());
  await userPage.reload();
  await userPage.waitForURL('**/login');
 });
}finally{
 if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2));
 await browser.close();
}

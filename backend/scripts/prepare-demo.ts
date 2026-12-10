/** Preview-first, API-driven local demo initializer. See docs/learning/04-DEMO_INITIALIZATION.md. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const prefix = 'ASTRAK-DEMO-V1';
const items = [
  { kind:'Excavator', category:'EXCAVATION', name:'Tracked excavator', spec:{bucketCubicMetres:1.2}, hours:125 },
  { kind:'Loader', category:'LOADING', name:'Wheel loader', spec:{bucketCubicMetres:2}, hours:185 },
  { kind:'Crane', category:'LIFTING', name:'Mobile crane', spec:{capacityTonnes:40}, hours:70 },
  { kind:'Compactor', category:'COMPACTION', name:'Soil compactor', spec:{drumWidthMetres:2}, hours:215 },
  { kind:'Generator', category:'POWER', name:'Site generator', spec:{capacityKva:125}, hours:150 },
] as const;
const projects = ['Metro viaduct','River bridge','Highway widening','Water treatment plant','Industrial warehouse'];
const marker = (n:number) => `${prefix}-${n+1}`;
const plan = {
  target: 'Explicitly approved loopback demo or guarded Neon review database', mode: 'additive, API-driven, no reset',
  counts: 'Maximum new rows on an empty namespace, not a database inventory; already matching rows are reused.',
  records: { projects:5, sites:5, categories:5, equipment:5, requirements:5, allocations:5, movements:5, submittedReadings:5, schedules:5, breakdowns:5, repairWorkOrders:5 },
  scope: 'New project/site pairs are reference records. Equipment and workflows use the existing approved shared project/site; no assignments are changed.',
  workflow: 'Each requirement is submitted and approved; each linked allocation remains DRAFT. Each independent movement is requested and cancelled before its equipment breakdown. Each breakdown creates an OPEN repair work order and a hold. Readings remain SUBMITTED.',
  notifications: 'Normal requirement and movement events enqueue eligible notifications; delivery depends on recipient scope and the existing outbox worker. No fabricated notifications or global outbox processing.',
  noWritesTo: ['accounts/passwords/assignments','verified hours','maintenance completion','manually inserted audit events','analytics'],
  codes: items.map((x,i)=>({code:marker(i),equipment:x.name,category:x.category,project:projects[i]})),
};
function guardUrl(value:string|undefined) {
  let url: URL; try { url = new URL(value ?? ''); } catch { throw new Error('A local DATABASE_URL is required.'); }
  const review = process.env.ASTRAK_DEMO_EXECUTION_APPROVED === 'astrak_review' && url.hostname.replace('-pooler.', '.') === 'ep-bitter-rice-b3dn3my3.c-4.ap-southeast-1.aws.neon.tech' && url.pathname === '/astrak_review' && url.searchParams.get('sslmode') === 'require';
  const local = url.hostname === '127.0.0.1' && url.port === '5433' && url.pathname === '/astrak_demo';
  if (!['postgres:','postgresql:'].includes(url.protocol) || !(local || review)) throw new Error('Refusing target: use the explicitly approved isolated review database or local demo database.');
  if (url.searchParams.has('host') || url.searchParams.has('hostaddr')) throw new Error('Connection host overrides are not allowed.');
}
if (process.argv.length === 2 || process.argv.includes('--preview')) { console.log(JSON.stringify(plan,null,2)); process.exit(0); }
if (process.argv.length !== 3 || process.argv[2] !== '--execute') throw new Error('Use --preview or --execute.');
if (!['astrak_demo','astrak_review'].includes(process.env.ASTRAK_DEMO_EXECUTION_APPROVED ?? '')) throw new Error('Execution requires an explicitly approved demo target.');
if (process.env.NODE_ENV === 'production') throw new Error('Production mode is forbidden.');
const dotenv = await import('dotenv'); dotenv.config({path:resolve('.env')});
if (process.env.NODE_ENV === 'production') throw new Error('Production mode is forbidden.');
guardUrl(process.env.DATABASE_URL); if (process.env.DIRECT_URL) guardUrl(process.env.DIRECT_URL);
const projectId = process.env.ASTRAK_DEMO_SCOPE_PROJECT_ID, siteId = process.env.ASTRAK_DEMO_SCOPE_SITE_ID;
if (!projectId || !siteId) throw new Error('Provide existing shared project and site IDs.');
const secrets = ['ADMIN','MANAGER','DIRECTOR'].map(role=>({ role, cookie:process.env[`ASTRAK_DEMO_${role}_SESSION`], csrf:process.env[`ASTRAK_DEMO_${role}_CSRF`] }));
if (secrets.some(s=>!s.cookie || !s.csrf)) throw new Error('Provide active session and CSRF values for ADMIN, MANAGER and DIRECTOR.');
const { PrismaClient } = await import('@prisma/client');
const { assertSchemaCompatible } = await import('../src/db/readiness.js');
const { PrismaAstrakRepository } = await import('../src/db/prisma-repository.js');
const { PrismaWorkOrderRepository } = await import('../src/maintenance/prisma-work-order-repository.js');
const { createApp } = await import('../src/app.js');
const { effectivePermissions } = await import('../src/auth/policy.js');
const { default: request } = await import('supertest');
const { default: pino } = await import('pino');
const { env } = await import('../src/config/env.js');
const db = new PrismaClient(), lockDb = new PrismaClient();
const hash = (s:string) => createHash('sha256').update(s).digest('hex');
try {
  const [identity] = await db.$queryRaw<Array<{database:string;address:string;port:number}>>`SELECT current_database() AS database, host(inet_server_addr()) AS address, inet_server_port() AS port`;
  if (process.env.ASTRAK_DEMO_EXECUTION_APPROVED === 'astrak_review' ? identity?.database !== 'astrak_review' : identity?.database !== 'astrak_demo' || identity.address !== '127.0.0.1' || identity.port !== 5433) throw new Error('Connected database identity mismatch.');
  await assertSchemaCompatible(db);
  const migrations = await db.$queryRaw<Array<{migration_name:string;checksum:string;finished_at:Date|null;rolled_back_at:Date|null}>>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations`;
  const dirs = readdirSync(resolve('prisma/migrations'),{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name);
  if (migrations.length !== dirs.length || dirs.some(name=>{const rows=migrations.filter(x=>x.migration_name===name);const raw=readFileSync(resolve('prisma/migrations',name,'migration.sql'),'utf8').replace(/^\uFEFF/,'');const lf=raw.replace(/\r\n/g,'\n');const texts=[raw,lf,lf.replace(/\n/g,'\r\n')];const variants=texts.flatMap(text=>[text,text.trimEnd(),`${text.trimEnd()}\n`,`${text.trimEnd()}\r\n`]).flatMap(text=>[text,`\uFEFF${text}`]).map(hash);return rows.length!==1 || !rows[0].finished_at || rows[0].rolled_back_at || !variants.includes(rows[0].checksum);} )) throw new Error('Migration history or checksums differ from the accepted local migrations.');
  const site=await db.site.findFirst({where:{id:siteId,projectId},select:{id:true}});if(!site)throw new Error('Existing scope project/site mismatch.');
  const repo = new PrismaAstrakRepository(db);
  const actors:Record<string,{id:string;cookie:string;csrf:string}> = {};
  for (const s of secrets) {
    const session=await db.session.findUnique({where:{idHash:hash(s.cookie!)}});
    if(!session || session.revokedAt || session.idleExpiresAt<=new Date() || session.absoluteExpiresAt<=new Date() || session.csrfHash!==hash(s.csrf!))throw new Error(`${s.role} session or CSRF token invalid.`);
    const u=await repo.findUserById(session.userId);
    const expected=s.role==='ADMIN'?'ADMINISTRATOR':s.role==='MANAGER'?'PROJECT_MANAGER':'PROJECT_DIRECTOR';
    if(!u || u.status!=='ACTIVE' || u.role!==expected)throw new Error(`${s.role} account has the wrong role or is inactive.`);
    const perms=effectivePermissions(u.role,u.grants);
    const needed=s.role==='ADMIN'?['projects.manage','sites.manage','settings.manage','equipment.create','maintenance.configure','repairs.report']:s.role==='MANAGER'?['requirements.create','requirements.submit','allocations.request','movements.request','readings.submit','notifications.read']:['requirements.review','notifications.read'];
    if(needed.some(p=>!perms.includes(p as any)))throw new Error(`${s.role} is missing a required effective permission.`);
    if(s.role!=='ADMIN' && (!u.projectIds.includes(projectId) || (u.siteIds.length>0 && !u.siteIds.includes(siteId)))) throw new Error(`${s.role} is not assigned to the existing shared scope.`);
    actors[s.role]={id:u.id,cookie:s.cookie!,csrf:s.csrf!};
  }
  if(new Set(Object.values(actors).map(a=>a.id)).size!==3)throw new Error('Three distinct actors are required.');
  const app=createApp({repository:repo,db,workOrders:new PrismaWorkOrderRepository(db),databaseReady:()=>assertSchemaCompatible(db),logger:pino({level:'silent'})});
  async function call(role:string, method:'post'|'patch', path:string, body:any){const actor=actors[role];const r=await request(app)[method](`/api/v1${path}`).set('Cookie',`${env.SESSION_COOKIE_NAME}=${actor.cookie}`).set('X-CSRF-Token',actor.csrf).send(body);if(r.status<200||r.status>=300)throw new Error(`${method.toUpperCase()} ${path} failed (${r.status}): ${r.body?.error?.code??'unknown'} ${r.body?.error?.message??''}`);return r.body.data;}
  const unique = <T,>(rows:T[], label:string):T|undefined=>{if(rows.length>1)throw new Error(`Ambiguous marker ${label}; refusing to modify.`);return rows[0];};
  await lockDb.$transaction(async tx=>{
    const [lock]=await tx.$queryRaw<Array<{ok:boolean}>>`SELECT pg_try_advisory_xact_lock(1889074311, 15501) AS ok`;
    if(!lock?.ok)throw new Error('Another demo initializer is running.');
    for(let i=0;i<items.length;i++){
      const x=items[i], tag=marker(i), code=`${prefix}-P${i+1}`, catCode=`ADV1-${x.category}`, eqCode=`${prefix}-E${i+1}`;
      const requirementReason=`${tag}: ${x.kind} required for synthetic construction works`;
      const allocationReason=`${tag}: Reserve ${x.name} for planned synthetic works`;
      const movementReason=`${tag}: Request synthetic relocation to the project pool`;
      const breakdownDescription=`${tag}: ${x.name} inspection required after a simulated site fault`;
      let project=await db.project.findUnique({where:{code}});
      if(project && (project.name!==`Synthetic ${projects[i]}` || project.status!=='ACTIVE'))throw new Error(`Project collision ${code}.`);
      if(!project)project=await call('ADMIN','post','/projects',{code,name:`Synthetic ${projects[i]}`,status:'ACTIVE'});
      let siteRow=await db.site.findUnique({where:{projectId_code:{projectId:project!.id,code:`ADV1-S${i+1}`}}});
      if(siteRow && siteRow.name!==`Synthetic ${projects[i]} site`)throw new Error(`Site collision ${tag}.`);
      if(!siteRow)await call('ADMIN','post',`/projects/${project!.id}/sites`,{code:`ADV1-S${i+1}`,name:`Synthetic ${projects[i]} site`,status:'ACTIVE'});
      let cat=await db.equipmentCategory.findUnique({where:{code:catCode}});
      if(cat && (cat.name!==`Synthetic ${x.category}` || !cat.active))throw new Error(`Category collision ${catCode}.`);
      if(!cat)cat=await call('ADMIN','post','/equipment-categories',{code:catCode,name:`Synthetic ${x.category}`});
      let equipment=await db.equipment.findUnique({where:{equipmentCode:eqCode}});
      if(equipment && (equipment.name!==`Synthetic ${x.name}` || equipment.categoryId!==cat!.id || equipment.currentProjectId!==projectId || equipment.currentSiteId!==siteId || equipment.type!==x.kind || JSON.stringify(equipment.specifications)!==JSON.stringify(x.spec)))throw new Error(`Equipment collision or changed scope ${eqCode}.`);
      if(!equipment)equipment=await call('ADMIN','post','/equipment',{equipmentCode:eqCode,name:`Synthetic ${x.name}`,categoryId:cat!.id,type:x.kind,specifications:x.spec,currentProjectId:projectId,currentSiteId:siteId,currentStatus:'AVAILABLE',maintenanceIntervalHours:250});
      const eid=equipment!.id;
      let reading=await db.hourReading.findUnique({where:{equipmentId_source_idempotencyKey:{equipmentId:eid,source:'MANUAL',idempotencyKey:`${tag}-reading`}}});
      if(reading && (reading.submittedById!==actors.MANAGER.id || Number(reading.submittedHours)!==x.hours || reading.remarks!==tag))throw new Error(`Reading collision ${tag}.`);
      if(!reading)await call('MANAGER','post',`/equipment/${eid}/hour-readings`,{readAt:'2026-01-01T04:30:00.000Z',submittedHours:x.hours,source:'MANUAL',remarks:tag,idempotencyKey:`${tag}-reading`,projectId,siteId});
      const schedules=await db.maintenanceSchedule.findMany({where:{equipmentId:eid,effectiveFrom:new Date('2026-01-01T00:00:00Z')}});
      if(schedules.length>1 || schedules.some(s=>Number(s.intervalHours)!==250 || Number(s.upcomingHours)!==50 || s.configuredById!==actors.ADMIN.id))throw new Error(`Schedule collision ${tag}.`);
      if(!schedules.length)await call('ADMIN','patch',`/equipment/${eid}/maintenance-schedule`,{intervalHours:250,alertBands:{upcomingAtOrBelowHours:50},effectiveFrom:'2026-01-01',reason:tag});
      let requirement=unique(await db.requirement.findMany({where:{justification:requirementReason}}),`requirement ${tag}`);
      if(requirement && (requirement.projectId!==projectId || requirement.siteId!==siteId || requirement.requestedById!==actors.MANAGER.id || requirement.categoryId!==cat!.id || requirement.equipmentType!==x.kind || JSON.stringify(requirement.specifications)!==JSON.stringify(x.spec)))throw new Error(`Requirement collision ${tag}.`);
      const createdRequirement = !requirement;
      if(!requirement)requirement=await call('MANAGER','post','/requirements',{projectId,siteId,categoryId:cat!.id,equipmentType:x.kind,specifications:x.spec,quantity:1,requiredFrom:'2031-01-15',requiredThrough:'2031-01-20',priority:'NORMAL',justification:requirementReason});
      if(!createdRequirement && ['DRAFT','SUBMITTED'].includes(requirement!.status))throw new Error(`Existing requirement ${tag} is incomplete; refusing to change an existing record.`);
      if(requirement!.status==='DRAFT')requirement=await call('MANAGER','post',`/requirements/${requirement!.id}/submit`,{expectedVersion:requirement!.version});
      if(requirement!.status==='SUBMITTED')requirement=await call('DIRECTOR','post',`/requirements/${requirement!.id}/review`,{decision:'APPROVE',reason:`${tag} synthetic approval`,expectedVersion:requirement!.version,allocationIds:[]});
      if(!['APPROVED','PARTIALLY_FULFILLED','FULFILLED'].includes(requirement!.status))throw new Error(`Requirement state changed ${tag}; review manually.`);
      let allocation=unique(await db.allocation.findMany({where:{reason:allocationReason}}),`allocation ${tag}`);
      if(allocation && (allocation.equipmentId!==eid || allocation.requirementId!==requirement!.id || allocation.projectId!==projectId || allocation.siteId!==siteId || allocation.requestedById!==actors.MANAGER.id))throw new Error(`Allocation collision ${tag}.`);
      if(!allocation)await call('MANAGER','post','/allocations',{equipmentId:eid,requirementId:requirement!.id,projectId,siteId,plannedDeploymentDate:'2031-01-15',expectedReleaseDate:'2031-01-20',responsibleUserIds:[actors.MANAGER.id],reason:allocationReason});
      let movement=unique(await db.movement.findMany({where:{reason:movementReason}}),`movement ${tag}`);
      if(movement && (movement.equipmentId!==eid || movement.allocationId!==null || movement.requestedById!==actors.MANAGER.id))throw new Error(`Movement collision ${tag}.`);
      const createdMovement = !movement;
      if(!movement)movement=await call('MANAGER','post','/movements',{equipmentId:eid,from:{kind:'SITE',projectId,siteId,label:null},to:{kind:'POOL',projectId,siteId:null,label:null},reason:movementReason});
      if(!createdMovement && movement!.status==='REQUESTED')throw new Error(`Existing movement ${tag} is incomplete; refusing to change an existing record.`);
      if(movement!.status==='REQUESTED')movement=await call('MANAGER','post',`/movements/${movement!.id}/cancel`,{expectedVersion:movement!.version,reason:'Synthetic demonstration cancellation'});
      if(movement!.status!=='CANCELLED')throw new Error(`Movement state changed ${tag}; review manually.`);
      const breakdown=unique(await db.breakdown.findMany({where:{description:breakdownDescription}}),`breakdown ${tag}`);
      if(breakdown && (breakdown.equipmentId!==eid || breakdown.reportedById!==actors.ADMIN.id))throw new Error(`Breakdown collision ${tag}.`);
      if(!breakdown)await call('ADMIN','post','/breakdowns',{equipmentId:eid,description:breakdownDescription,severity:'HIGH',safetyImplications:'Synthetic example: isolate equipment pending inspection.',immediateAction:'Synthetic demonstration report; no actual equipment is affected.'});
      console.log(`${tag}: checked or created through supported APIs`);
    }
  },{timeout:180000,maxWait:10000});
  console.log('Initialization complete. Notifications require the normal configured outbox worker.');
} finally { await lockDb.$disconnect(); await db.$disconnect(); }

import {enqueueNotifications,scopedRecipients} from '../notifications/outbox.js';
import {authorizeMutation} from '../auth/transaction-authorization.js';
import { Router } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import type { Actor } from '../http/types.js';
import { requireAuth, requireCsrf, requirePermission, requireRole } from '../auth/middleware.js';
import { badRequest, conflict, forbidden, notFound } from '../http/errors.js';
import { validate } from '../http/validation.js';

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const statuses = ['DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','PARTIALLY_FULFILLED','REJECTED','FULFILLED','CANCELLED'] as const;
const params = z.object({ requirementId: uuid }).strict();
const query = z.object({ page:z.coerce.number().int().min(1).default(1), pageSize:z.coerce.number().int().min(1).max(100).default(25), projectId:uuid.optional(), siteId:uuid.optional(), status:z.enum(statuses).optional(), priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).optional(), from:day.optional(), to:day.optional(), sort:z.enum(['requiredFrom','createdAt','priority','status']).default('createdAt'), order:z.enum(['asc','desc']).default('desc') }).strict().refine(x=>!x.from||!x.to||x.from<=x.to);
const fields = { siteId:uuid.nullable().optional(), categoryId:uuid.nullable().optional(), equipmentType:z.string().trim().min(1).max(200).optional(), specifications:z.record(z.string(),z.union([z.string(),z.number().finite(),z.boolean(),z.null()])).optional(), quantity:z.number().int().positive().max(100000).optional(), requiredFrom:day.optional(), requiredThrough:day.nullable().optional(), expectedDurationDays:z.number().int().positive().max(36500).nullable().optional(), priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).optional(), justification:z.string().trim().min(1).max(4000).optional() };
const create = z.object({ projectId:uuid, siteId:uuid.nullable().optional(), categoryId:uuid.nullable().optional(), equipmentType:z.string().trim().min(1).max(200), specifications:z.record(z.string(),z.union([z.string(),z.number().finite(),z.boolean(),z.null()])).default({}), quantity:z.number().int().positive().max(100000), requiredFrom:day, requiredThrough:day.nullable().optional(), expectedDurationDays:z.number().int().positive().max(36500).nullable().optional(), priority:z.enum(['LOW','NORMAL','HIGH','URGENT']), justification:z.string().trim().min(1).max(4000) }).strict().refine(x=>!x.requiredThrough||x.requiredThrough>=x.requiredFrom);
const patch = z.object({...fields,expectedVersion:z.number().int().positive()}).strict().refine(x=>Object.keys(x).some(k=>k!=='expectedVersion'));
const version = z.object({ expectedVersion:z.number().int().positive() }).strict();
const review = z.object({ decision:z.enum(['APPROVE','PARTIALLY_FULFILL','REJECT']), reason:z.string().trim().min(1).max(4000), expectedVersion:z.number().int().positive(), allocationIds:z.array(uuid).max(100).default([]) }).strict();
export function whereScope(actor:Actor):Prisma.RequirementWhereInput {
  if(actor.role==='ADMINISTRATOR'||actor.role==='PROJECT_DIRECTOR') return {};
  if(actor.role==='SITE_SUPERVISOR') return { projectId:{in:actor.projectIds}, siteId:{in:actor.siteIds} };
  return { projectId:{in:actor.projectIds}, ...(actor.siteIds.length>0?{OR:[{siteId:null},{siteId:{in:actor.siteIds}}]}:{}) };
}
export function inScope(actor:Actor, projectId:string, siteId:string|null) {
  return (actor.role==='ADMINISTRATOR'||actor.role==='PROJECT_DIRECTOR'||actor.projectIds.includes(projectId)) && !(siteId&&(actor.role==='SITE_SUPERVISOR'||actor.siteIds.length>0)&&!actor.siteIds.includes(siteId)) && !(actor.role==='SITE_SUPERVISOR'&&!siteId);
}
function dto(row:any) { return {...row,requiredFrom:row.requiredFrom.toISOString().slice(0,10),requiredThrough:row.requiredThrough?.toISOString().slice(0,10)??null,createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString()}; }
const meta=(requestId:string)=>({requestId});
async function scopedRequirement(db:PrismaClient|Prisma.TransactionClient,id:string,actor:Actor) {
 const row=await db.requirement.findUnique({where:{id}});
 if(!row||!inScope(actor,row.projectId,row.siteId)) throw notFound();
 return row;
}
async function availability(db:PrismaClient|Prisma.TransactionClient,row:any) {
 const allocations=await db.allocation.findMany({where:{requirementId:row.id},orderBy:{plannedDeploymentDate:'asc'}});
 const through=row.requiredThrough??(row.expectedDurationDays?new Date(row.requiredFrom.getTime()+row.expectedDurationDays*86400000):null);
 const known=allocations.filter(a=>['APPROVED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED'].includes(a.status) && (!through||a.plannedDeploymentDate<=through) && (!a.expectedReleaseDate||a.expectedReleaseDate>=row.requiredFrom));
 const unique=new Set(known.map(a=>a.equipmentId));
 const count=known.length?unique.size:null;
 return {confirmedAvailability:count,expectedAvailability:count,blockingReasons:count===null?['No linked approved allocation data is available.']:[],calculatedAt:new Date().toISOString(),allocations};
}
export function createRequirementRouter(repository:AstrakRepository,db:PrismaClient) {
 const r=Router(), auth=requireAuth(repository);
 r.get('/requirements',auth,requirePermission('requirements.read'),validate('query',query),async(req,res)=>{
  const q=res.locals.validated.query as z.infer<typeof query>; const actor=req.actor!;
  const where:Prisma.RequirementWhereInput={AND:[whereScope(actor),...(q.projectId?[{projectId:q.projectId}]:[]),...(q.siteId?[{siteId:q.siteId}]:[]),...(q.status?[{status:q.status}]:[]),...(q.priority?[{priority:q.priority}]:[]),...(q.from||q.to?[{requiredFrom:{...(q.to?{lte:new Date(q.to)}:{}),...(q.from?{gte:new Date(q.from)}:{})}}]:[])]};
  const [rows,total]=await db.$transaction([db.requirement.findMany({where,orderBy:{[q.sort]:q.order},skip:(q.page-1)*q.pageSize,take:q.pageSize}),db.requirement.count({where})]);
  res.json({data:rows.map(dto),meta:{requestId:req.requestId,page:q.page,pageSize:q.pageSize,total,totalPages:total?Math.ceil(total/q.pageSize):0}});
 });
 r.post('/requirements',auth,requirePermission('requirements.create'),requireCsrf,validate('body',create),async(req,res)=>{
  const x=res.locals.validated.body as z.infer<typeof create>,actor=req.actor!;
  if(!inScope(actor,x.projectId,x.siteId??null))throw forbidden();
  const [project,site]=await Promise.all([db.project.findUnique({where:{id:x.projectId},select:{id:true}}),x.siteId?db.site.findFirst({where:{id:x.siteId,projectId:x.projectId},select:{id:true}}):Promise.resolve(null)]);
  if(!project||(x.siteId&&!site))throw badRequest([{code:'INVALID_REFERENCE',message:'Project or site is invalid.'}]);
  const result=await db.$transaction(async tx=>{await authorizeMutation(tx,actor,'requirements.create');if(!inScope(actor,x.projectId,x.siteId??null))throw forbidden();if(x.categoryId&&!await tx.equipmentCategory.findFirst({where:{id:x.categoryId,active:true},select:{id:true}}))throw badRequest([{field:'categoryId',code:'INVALID_REFERENCE',message:'Category must be active and exist.'}]);const row=await tx.requirement.create({data:{...x,siteId:x.siteId??null,categoryId:x.categoryId??null,requiredFrom:new Date(x.requiredFrom),requiredThrough:x.requiredThrough?new Date(x.requiredThrough):null,requestedById:actor.id}});await tx.auditEvent.create({data:{actorId:actor.id,actorType:'USER',action:'requirement.create',resourceType:'requirement',resourceId:row.id,outcome:'SUCCESS',requestId:req.requestId,after:{status:row.status,version:row.version}}});return row;});
  res.status(201).json({data:dto(result),meta:meta(req.requestId)});
 });
 r.get('/requirements/:requirementId',auth,requirePermission('requirements.read'),validate('params',params),async(req,res)=>{const row=await scopedRequirement(db,res.locals.validated.params.requirementId,req.actor!);const av=await availability(db,row);const visible=av.allocations.filter(a=>inScope(req.actor!,a.projectId,a.siteId));res.json({data:{...dto(row),availability:{...av,allocations:undefined},allocations:visible},meta:meta(req.requestId)});});
 r.get('/requirements/:requirementId/availability',auth,requirePermission('requirements.read'),validate('params',params),async(req,res)=>{const row=await scopedRequirement(db,res.locals.validated.params.requirementId,req.actor!);const av=await availability(db,row);res.json({data:{requirementId:row.id,confirmedAvailability:av.confirmedAvailability,expectedAvailability:av.expectedAvailability,blockingReasons:av.blockingReasons,commitments:av.allocations.filter(a=>inScope(req.actor!,a.projectId,a.siteId)),calculatedAt:av.calculatedAt},meta:meta(req.requestId)});});
 r.patch('/requirements/:requirementId',auth,requirePermission('requirements.create'),requireCsrf,validate('params',params),validate('body',patch),async(req,res)=>{
  const id=res.locals.validated.params.requirementId,x=res.locals.validated.body as z.infer<typeof patch>,actor=req.actor!;
  const result=await db.$transaction(async tx=>{await authorizeMutation(tx,actor,'requirements.create');const old=await scopedRequirement(tx,id,actor);if(old.status!=='DRAFT')throw conflict('INVALID_TRANSITION','Only drafts can be edited.');if(old.version!==x.expectedVersion)throw conflict('VERSION_CONFLICT','Requirement changed; refresh and retry.');if(old.requestedById!==actor.id&&actor.role!=='ADMINISTRATOR'&&actor.role!=='PROJECT_DIRECTOR')throw forbidden();const projectId=old.projectId,siteId=x.siteId===undefined?old.siteId:x.siteId;if(!inScope(actor,projectId,siteId))throw forbidden();if(siteId&&!await tx.site.findFirst({where:{id:siteId,projectId}}))throw badRequest([{field:'siteId',code:'INVALID_REFERENCE',message:'Site must belong to the project.'}]);if(x.categoryId&&!await tx.equipmentCategory.findFirst({where:{id:x.categoryId,active:true},select:{id:true}}))throw badRequest([{field:'categoryId',code:'INVALID_REFERENCE',message:'Category must be active and exist.'}]);const requiredFrom=x.requiredFrom?new Date(x.requiredFrom):old.requiredFrom,requiredThrough=x.requiredThrough===undefined?old.requiredThrough:x.requiredThrough?new Date(x.requiredThrough):null;if(requiredThrough&&requiredThrough<requiredFrom)throw badRequest([{field:'requiredThrough',code:'INVALID_RANGE',message:'End date precedes start date.'}]);const data:any={...x,siteId,requiredFrom,requiredThrough,version:{increment:1}};delete data.expectedVersion;const changed=await tx.requirement.updateMany({where:{id,status:'DRAFT',version:old.version},data});if(!changed.count)throw conflict('VERSION_CONFLICT','Requirement changed; refresh and retry.');const row=await tx.requirement.findUniqueOrThrow({where:{id}});await tx.auditEvent.create({data:{actorId:actor.id,actorType:'USER',action:'requirement.edit',resourceType:'requirement',resourceId:id,before:{version:old.version},after:{version:row.version},outcome:'SUCCESS',requestId:req.requestId}});return row;});res.json({data:dto(result),meta:meta(req.requestId)});
 });
 r.post('/requirements/:requirementId/submit',auth,requirePermission('requirements.submit'),requireCsrf,validate('params',params),validate('body',version),async(req,res)=>{const id=res.locals.validated.params.requirementId,{expectedVersion}=res.locals.validated.body as z.infer<typeof version>,actor=req.actor!;const row=await db.$transaction(async tx=>{await authorizeMutation(tx,actor,'requirements.submit');const old=await scopedRequirement(tx,id,actor);if(old.requestedById!==actor.id)throw forbidden();const changed=await tx.requirement.updateMany({where:{id,status:'DRAFT',version:expectedVersion},data:{status:'SUBMITTED',version:{increment:1}}});if(!changed.count)throw conflict('VERSION_CONFLICT','Requirement changed or is no longer a draft.');const current=await tx.requirement.findUniqueOrThrow({where:{id}});await tx.auditEvent.create({data:{actorId:actor.id,actorType:'USER',action:'requirement.submit',resourceType:'requirement',resourceId:id,before:{status:old.status,version:old.version},after:{status:current.status,version:current.version},outcome:'SUCCESS',requestId:req.requestId}});const recipients=await scopedRecipients(tx,current.projectId,current.siteId,{roles:['PROJECT_DIRECTOR'],permission:'requirements.review',excludeId:actor.id});await enqueueNotifications(tx,{key:`requirement:${id}:submit:${current.version}`,recipients,kind:'REQUIREMENT_SUBMITTED',title:'Requirement submitted',message:'A requirement is awaiting review.',resourceType:'REQUIREMENT',resourceId:id,suggestedAction:'Review requirement'});return current;});res.json({data:dto(row),meta:meta(req.requestId)});});
 r.post('/requirements/:requirementId/review',auth,requireRole('PROJECT_DIRECTOR','ADMINISTRATOR'),requirePermission('requirements.review'),requireCsrf,validate('params',params),validate('body',review),async(req,res)=>{const id=res.locals.validated.params.requirementId,x=res.locals.validated.body as z.infer<typeof review>,actor=req.actor!;const row=await db.$transaction(async tx=>{await authorizeMutation(tx,actor,'requirements.review',['PROJECT_DIRECTOR','ADMINISTRATOR']);const old=await scopedRequirement(tx,id,actor);if(old.requestedById===actor.id)throw forbidden('Requesters cannot review their own requirement.');if(old.status!=='SUBMITTED')throw conflict('INVALID_TRANSITION','Only submitted requirements can be reviewed.');if(old.version!==x.expectedVersion)throw conflict('VERSION_CONFLICT','Requirement changed; refresh and retry.');const allocations=x.allocationIds.length?await tx.allocation.findMany({where:{id:{in:x.allocationIds},requirementId:id,projectId:old.projectId,...(old.siteId?{siteId:old.siteId}:{})}}):[];if(allocations.length!==new Set(x.allocationIds).size)throw badRequest([{field:'allocationIds',code:'INVALID_REFERENCE',message:'Allocations must be linked to this requirement and match its scope.'}]);const status=x.decision==='APPROVE'?'APPROVED':x.decision==='REJECT'?'REJECTED':'PARTIALLY_FULFILLED';const av=await availability(tx,old);const count=av.confirmedAvailability;const changed=await tx.requirement.updateMany({where:{id,status:'SUBMITTED',version:x.expectedVersion},data:{status,availableQuantity:count,shortfallQuantity:count===null?null:Math.max(0,old.quantity-count),version:{increment:1}}});if(!changed.count)throw conflict('VERSION_CONFLICT','Requirement changed; refresh and retry.');const current=await tx.requirement.findUniqueOrThrow({where:{id}});await tx.auditEvent.create({data:{actorId:actor.id,actorType:'USER',action:'requirement.review',resourceType:'requirement',resourceId:id,before:{status:old.status,version:old.version},after:{status:current.status,version:current.version},reason:x.reason,outcome:x.decision,requestId:req.requestId,metadata:{allocationIds:x.allocationIds}}});const recipients=await scopedRecipients(tx,current.projectId,current.siteId,{ids:[current.requestedById],permission:'requirements.read',excludeId:actor.id});await enqueueNotifications(tx,{key:`requirement:${id}:review:${current.version}`,recipients,kind:`REQUIREMENT_${current.status}`,title:'Requirement reviewed',message:'A requirement decision is available.',resourceType:'REQUIREMENT',resourceId:id,suggestedAction:'View requirement'});if((current.shortfallQuantity??0)>0)await enqueueNotifications(tx,{key:`requirement:${id}:shortfall:${current.version}`,recipients,kind:'REQUIREMENT_SHORTFALL',title:'Requirement shortfall',message:'An equipment requirement has an unresolved shortfall.',resourceType:'REQUIREMENT',resourceId:id,suggestedAction:'Review requirement'});return current;});res.json({data:dto(row),meta:meta(req.requestId)});});
 r.post('/requirements/:requirementId/cancel', auth, requirePermission('requirements.submit'), requireCsrf,
  validate('params', params), validate('body', version), async (req, res) => {
   const { requirementId } = res.locals.validated.params;
   const { expectedVersion } = res.locals.validated.body as z.infer<typeof version>;
   const actor = req.actor!;
   const row = await db.$transaction(async tx => {
    await authorizeMutation(tx, actor, 'requirements.submit');
    const previous = await scopedRequirement(tx, requirementId, actor);
    if (previous.requestedById !== actor.id) throw forbidden();
    if (!['DRAFT', 'SUBMITTED'].includes(previous.status)) throw conflict('INVALID_TRANSITION', 'Only draft and submitted requirements can be cancelled.');
    const changed = await tx.requirement.updateMany({
     where: { id: requirementId, status: previous.status, version: expectedVersion },
     data: { status: 'CANCELLED', version: { increment: 1 } },
    });
    if (!changed.count) throw conflict('VERSION_CONFLICT', 'Requirement changed; refresh and retry.');
    const current = await tx.requirement.findUniqueOrThrow({ where: { id: requirementId } });
    await tx.auditEvent.create({ data: {
     actorId: actor.id, actorType: 'USER', action: 'requirement.cancel', resourceType: 'requirement',
     resourceId: requirementId, before: { status: previous.status, version: previous.version },
     after: { status: current.status, version: current.version }, outcome: 'SUCCESS', requestId: req.requestId,
    } });
    if (previous.status === 'SUBMITTED') {
     const recipients = await scopedRecipients(tx, current.projectId, current.siteId, { roles: ['PROJECT_DIRECTOR'], permission: 'requirements.review', excludeId: actor.id });
     await enqueueNotifications(tx, { key: `requirement:${requirementId}:cancel:${current.version}`, recipients, kind: 'REQUIREMENT_CANCELLED',
      title: 'Requirement cancelled', message: 'The requester withdrew a submitted equipment requirement.',
      resourceType: 'REQUIREMENT', resourceId: requirementId });
    }
    return current;
   });
   res.json({ data: dto(row), meta: meta(req.requestId) });
  });
 return r;
}

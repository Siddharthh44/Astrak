import { assertCorporateEmail } from '../auth/corporate-policy.js';
import { createHash } from 'node:crypto';
import argon2 from 'argon2';
import { Prisma, PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import type { AstrakRepository } from '../auth/repository.js';
import { randomToken, sha256 } from '../auth/crypto.js';
import { effectivePermissions, HUMAN_ROLES, PERMISSION_KEYS } from '../auth/policy.js';
import { requireAuth, requireCsrf, requirePermission, requireRole } from '../auth/middleware.js';
import { validate } from '../http/validation.js';
import { ApiError, badRequest, conflict, forbidden, notFound } from '../http/errors.js';

const uuid=z.string().uuid();
const createSchema=z.object({authMode:z.enum(['LOCAL','CORPORATE_SSO']).default('LOCAL'),email:z.string().trim().email().max(320).transform(s=>s.toLowerCase()),fullName:z.string().trim().min(1).max(160),role:z.enum(HUMAN_ROLES),projectIds:z.array(uuid).max(500),siteIds:z.array(uuid).max(500),permissionGrants:z.array(z.enum(PERMISSION_KEYS)).max(48).optional()}).strict();
const safeUser={id:true,fullName:true,email:true,role:true,status:true,authMode:true,lastLoginAt:true,createdAt:true,updatedAt:true,projectAccess:{select:{projectId:true}},siteAccess:{select:{siteId:true}},grants:{select:{permission:true,granted:true}}} as const;
const safeInvitation={id:true,userId:true,createdAt:true,expiresAt:true,acceptedAt:true,revokedAt:true,user:{select:{email:true,fullName:true,role:true,status:true}}} as const;
const administrative=['users.manage','settings.manage','ai.configure'];
function snapshot(u:any){return {email:u.email,role:u.role,projectIds:u.projectAccess.map((x:any)=>x.projectId).sort(),siteIds:u.siteAccess.map((x:any)=>x.siteId).sort(),grants:u.grants.map((g:any)=>({permission:g.permission,granted:g.granted})).sort((a:any,b:any)=>a.permission.localeCompare(b.permission))};}
function dto(u:any){return {id:u.id,fullName:u.fullName,email:u.email,role:u.role,status:u.status,lastLoginAt:u.lastLoginAt,createdAt:u.createdAt,updatedAt:u.updatedAt,projectIds:u.projectAccess.map((x:any)=>x.projectId),siteIds:u.siteAccess.map((x:any)=>x.siteId),permissions:effectivePermissions(u.role,u.grants)}}
async function actorLock(tx:Prisma.TransactionClient,id:string){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(17482931)`;
 const actor=await tx.user.findUnique({where:{id},select:{role:true,status:true,grants:true}});
 if(!actor||actor.role!=='ADMINISTRATOR'||actor.status!=='ACTIVE'||!effectivePermissions(actor.role,actor.grants).includes('users.manage'))throw forbidden();
}
async function assertPasswordSafe(password:string){
 const hash=createHash('sha1').update(password,'utf8').digest('hex').toUpperCase();
 let response:Response;
 try { response=await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0,5)}`,{headers:{'Add-Padding':'true'},signal:AbortSignal.timeout(5000)}); } catch { throw new ApiError(503,'PASSWORD_CHECK_UNAVAILABLE','Password safety check is unavailable.'); }
 if(!response.ok)throw new ApiError(503,'PASSWORD_CHECK_UNAVAILABLE','Password safety check is unavailable.');
 let body:string;try{body=await response.text()}catch{throw new ApiError(503,'PASSWORD_CHECK_UNAVAILABLE','Password safety check is unavailable.');}
 const entries=body.split(/\r?\n/).map(line=>/^([0-9A-F]{35}):(\d+)$/.exec(line)).filter((x):x is RegExpExecArray=>x!==null);
 if(!entries.length)throw new ApiError(503,'PASSWORD_CHECK_UNAVAILABLE','Password safety check is unavailable.');
 const found=entries.some(entry=>entry[1]===hash.slice(5)&&Number(entry[2])>0);
 if(found)throw badRequest([{field:'password',code:'BREACHED_PASSWORD',message:'Choose a password that has not appeared in a breach.'}]);
}
export function createInvitationRouter(repository:AstrakRepository,db:PrismaClient){
 const r=Router(),auth=requireAuth(repository);
 r.post('/auth/password/change',auth,requireCsrf,validate('body',z.object({currentPassword:z.string().min(1).max(256),newPassword:z.string().min(env.PASSWORD_MIN_LENGTH).max(256)}).strict()),async(req,res)=>{
  const {currentPassword,newPassword}=res.locals.validated.body as {currentPassword:string;newPassword:string};
  const user=await db.user.findUnique({where:{id:req.actor!.id},select:{passwordHash:true,status:true,authMode:true}});
  if(user?.authMode==='CORPORATE_SSO')throw forbidden('Corporate credentials are managed by the identity provider.');
  if(!user?.passwordHash||user.status!=='ACTIVE'||!await argon2.verify(user.passwordHash,currentPassword).catch(()=>false))throw forbidden('Current password is incorrect.');
  await assertPasswordSafe(newPassword);
  const passwordHash=await argon2.hash(newPassword,{type:argon2.argon2id});
  await db.$transaction(async tx=>{
   const updated=await tx.user.updateMany({where:{id:req.actor!.id,status:'ACTIVE',passwordHash:user.passwordHash},data:{passwordHash}});
   if(updated.count!==1)throw conflict('PASSWORD_CHANGED','Account credentials changed; retry authentication.');
   await tx.$queryRaw`SELECT id_hash FROM sessions WHERE id_hash=${req.sessionIdHash!} FOR UPDATE`;
   const session=await tx.session.findFirst({where:{idHash:req.sessionIdHash!,userId:req.actor!.id,revokedAt:null,idleExpiresAt:{gt:new Date()},absoluteExpiresAt:{gt:new Date()}}});
   if(!session)throw forbidden();
   await tx.session.updateMany({where:{userId:req.actor!.id,idHash:{not:req.sessionIdHash!},revokedAt:null},data:{revokedAt:new Date()}});
   await tx.auditEvent.create({data:{actorId:req.actor!.id,actorType:'USER',action:'USER_PASSWORD_CHANGED',resourceType:'USER',resourceId:req.actor!.id,requestId:req.requestId,outcome:'SUCCESS'}});
  });res.status(204).end();
 });
 const admin=[auth,requireRole('ADMINISTRATOR'),requirePermission('users.manage'),requireCsrf];
 const create=async(req:any,res:any)=>{
  const x=res.locals.validated.body as z.infer<typeof createSchema>;
  if(x.authMode==='CORPORATE_SSO')assertCorporateEmail(x.email);
  if(x.role==='ADMINISTRATOR'||x.permissionGrants?.some(p=>administrative.includes(p)))throw forbidden('Administrative privileges require approved bootstrap provisioning.');
  if(new Set(x.projectIds).size!==x.projectIds.length||new Set(x.siteIds).size!==x.siteIds.length||new Set(x.permissionGrants??[]).size!==(x.permissionGrants??[]).length)throw badRequest();
  const token=randomToken(); const expiresAt=new Date(Date.now()+env.INVITATION_EXPIRY_HOURS*60*60*1000);
  try {
   const user=await db.$transaction(async tx=>{
    await actorLock(tx,req.actor.id);
    const [projects,sites]=await Promise.all([tx.project.count({where:{id:{in:x.projectIds}}}),tx.site.count({where:{id:{in:x.siteIds},projectId:{in:x.projectIds}}})]);
    if(projects!==x.projectIds.length||sites!==x.siteIds.length)throw badRequest([{code:'INVALID_SCOPE',message:'Sites must belong to assigned projects.'}]);
    if(await tx.user.findFirst({where:{email:{equals:x.email,mode:'insensitive'}}}))throw conflict('DUPLICATE_EMAIL','Email is already in use.');
    const u=await tx.user.create({data:{authMode:x.authMode,email:x.email,fullName:x.fullName,role:x.role,status:'INVITED',passwordHash:null,projectAccess:{create:x.projectIds.map(projectId=>({projectId}))},siteAccess:{create:x.siteIds.map(siteId=>({siteId}))},grants:{create:(x.permissionGrants??[]).map(permission=>({permission,granted:true}))}},select:safeUser});
    const inv=x.authMode==='LOCAL'?await tx.invitation.create({data:{userId:u.id,tokenHash:sha256(token),expiresAt,scope:snapshot(u)}}):null;
    await tx.auditEvent.createMany({data:[{actorId:req.actor.id,actorType:'USER',action:'USER_CREATED',resourceType:'USER',resourceId:u.id,requestId:req.requestId,outcome:'SUCCESS',after:{email:u.email,role:u.role,status:u.status}},{actorId:req.actor.id,actorType:'USER',action:inv?'INVITATION_CREATED':'CORPORATE_ACCOUNT_PROVISIONED',resourceType:'INVITATION',resourceId:inv?.id??u.id,requestId:req.requestId,outcome:'SUCCESS'}]});
    return dto(u);
   });
   res.set('Cache-Control','no-store').status(201).json({data:user,meta:{requestId:req.requestId,...(x.authMode==='LOCAL'?{invitationToken:token,invitationExpiresAt:expiresAt,delivery:'MANUAL_REQUIRED'}:{delivery:'CORPORATE_SSO_PENDING'})}});
  } catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw conflict('DUPLICATE_EMAIL','Email is already in use.');throw error;}
 };
 r.post('/users',...admin,validate('body',createSchema),create);
 r.post('/auth/invitations',...admin,validate('body',createSchema),create);
 r.get('/auth/invitations',auth,requireRole('ADMINISTRATOR'),requirePermission('users.manage'),async(req,res)=>{const items=await db.invitation.findMany({select:safeInvitation,orderBy:{createdAt:'desc'},take:100});res.json({data:items,meta:{requestId:req.requestId}})});
 r.get('/auth/invitations/:invitationId',auth,requireRole('ADMINISTRATOR'),requirePermission('users.manage'),validate('params',z.object({invitationId:uuid})),async(req,res)=>{const row=await db.invitation.findUnique({where:{id:res.locals.validated.params.invitationId},select:safeInvitation});if(!row)throw notFound();res.json({data:row,meta:{requestId:req.requestId}})});
 r.post('/auth/invitations/:invitationId/revoke',...admin,validate('params',z.object({invitationId:uuid})),async(req,res)=>{const id=res.locals.validated.params.invitationId;await db.$transaction(async tx=>{await actorLock(tx,req.actor!.id);const changed=await tx.invitation.updateMany({where:{id,acceptedAt:null,revokedAt:null},data:{revokedAt:new Date()}});if(!changed.count)throw conflict('INVALID_INVITATION','Invitation is unavailable.');await tx.auditEvent.create({data:{actorId:req.actor!.id,actorType:'USER',action:'INVITATION_REVOKED',resourceType:'INVITATION',resourceId:id,requestId:req.requestId,outcome:'SUCCESS'}})});res.status(204).end()});
 r.post('/auth/invitations/:invitationId/resend',...admin,validate('params',z.object({invitationId:uuid})),async(req,res)=>{const id=res.locals.validated.params.invitationId,token=randomToken(),expiresAt=new Date(Date.now()+env.INVITATION_EXPIRY_HOURS*60*60*1000);await db.$transaction(async tx=>{await actorLock(tx,req.actor!.id);const inv=await tx.invitation.findUnique({where:{id},include:{user:{select:safeUser}}});if(!inv||inv.acceptedAt||inv.user.status!=='INVITED')throw conflict('INVALID_INVITATION','Invitation is unavailable.');await tx.invitation.updateMany({where:{userId:inv.userId,acceptedAt:null,revokedAt:null},data:{revokedAt:new Date()}});const replacement=await tx.invitation.create({data:{userId:inv.userId,tokenHash:sha256(token),expiresAt,scope:snapshot(inv.user)}});await tx.auditEvent.create({data:{actorId:req.actor!.id,actorType:'USER',action:'INVITATION_REGENERATED',resourceType:'INVITATION',resourceId:replacement.id,requestId:req.requestId,outcome:'SUCCESS'}})});res.set('Cache-Control','no-store').status(201).json({data:{expiresAt,delivery:'MANUAL_REQUIRED',invitationToken:token},meta:{requestId:req.requestId}})});
 r.post('/auth/invitations/accept',validate('body',z.object({token:z.string().min(32).max(256),password:z.string().min(env.PASSWORD_MIN_LENGTH).max(256)}).strict()),async(req,res)=>{const {token,password}=res.locals.validated.body as {token:string;password:string};const tokenHash=sha256(token);const initial=await db.invitation.findUnique({where:{tokenHash}});if(!initial||initial.revokedAt||initial.acceptedAt||initial.expiresAt<=new Date())throw conflict('INVALID_INVITATION','Invitation is invalid or expired.');const intended=await db.user.findUnique({where:{id:initial.userId},select:{authMode:true}});if(intended?.authMode!=='LOCAL')throw forbidden('Corporate credentials are managed by the identity provider.');await assertPasswordSafe(password);const passwordHash=await argon2.hash(password,{type:argon2.argon2id});await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(17482931)`;const current=await tx.user.findUnique({where:{id:initial.userId},select:safeUser});const original=initial.scope as any;const currentScope=current&&snapshot(current);if(current?.authMode!=='LOCAL')throw forbidden('Corporate credentials are managed by the identity provider.');if(!currentScope||currentScope.email!==original.email||currentScope.role!==original.role||JSON.stringify(currentScope.projectIds)!==JSON.stringify(original.projectIds)||JSON.stringify(currentScope.siteIds)!==JSON.stringify(original.siteIds)||JSON.stringify(currentScope.grants.map((g:any)=>[g.permission,g.granted]))!==JSON.stringify(original.grants.map((g:any)=>[g.permission,g.granted])))throw conflict('INVALID_INVITATION','Invitation is invalid or expired.');const now=new Date();const used=await tx.invitation.updateMany({where:{id:initial.id,acceptedAt:null,revokedAt:null,expiresAt:{gt:now},user:{status:'INVITED'}},data:{acceptedAt:now}});if(used.count!==1)throw conflict('INVALID_INVITATION','Invitation is invalid or expired.');const updated=await tx.user.updateMany({where:{id:initial.userId,status:'INVITED'},data:{passwordHash,status:'ACTIVE'}});if(updated.count!==1)throw conflict('INVALID_INVITATION','Invitation is invalid or expired.');await tx.invitation.updateMany({where:{userId:initial.userId,id:{not:initial.id},acceptedAt:null,revokedAt:null},data:{revokedAt:now}});await tx.auditEvent.create({data:{actorId:initial.userId,actorType:'USER',action:'INVITATION_ACCEPTED',resourceType:'INVITATION',resourceId:initial.id,requestId:req.requestId,outcome:'SUCCESS'}})});res.status(204).end()});
 return r;
}

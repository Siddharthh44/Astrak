import {Prisma} from '@prisma/client';
import type {Actor} from '../http/types.js';
import {effectivePermissions,type PermissionKey,type HumanRole} from './policy.js';
import {forbidden,conflict} from '../http/errors.js';
/** Actor first, then resource locks. NO KEY UPDATE permits unrelated FK checks. */
export async function authorizeMutation(tx:Prisma.TransactionClient,actor:Actor,permission:PermissionKey,roles?:readonly HumanRole[]):Promise<void>{
 try{await tx.$queryRaw`SELECT id FROM users WHERE id=${actor.id}::uuid FOR NO KEY UPDATE`;}catch(error){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&(error.code==='P2034'||error.code==='P2010'&&error.meta?.code==='40001'))throw conflict('CONFLICT','Authorization changed concurrently; retry with current access.');
  throw error;
 }
 const user=await tx.user.findUnique({where:{id:actor.id},include:{grants:true,projectAccess:true,siteAccess:true}});
 if(!user||user.status!=='ACTIVE')throw forbidden();
 const permissions=effectivePermissions(user.role,user.grants);
 if(!permissions.includes(permission)||(roles&&!roles.includes(user.role)))throw forbidden();
 Object.assign(actor,{role:user.role,status:user.status,permissions,projectIds:user.projectAccess.map(x=>x.projectId),siteIds:user.siteAccess.map(x=>x.siteId)});
}

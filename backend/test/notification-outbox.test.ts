vi.mock('../src/notifications/visibility.js',()=>({notificationVisibility:async()=>({})}));
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { processOneOutbox } from '../src/notifications/outbox.js';

describe('notification outbox', () => {
  it('returns without writing when there is no ready event', async () => {
    const db={ $transaction: async (fn: any)=>fn({ $queryRaw: async()=>[] }) } as unknown as PrismaClient;
    expect(await processOneOutbox(db)).toBe(false);
  });
  it('records a retry when materialization fails', async () => {
    const updateMany=vi.fn().mockResolvedValue({count:1});
    const db={
      $transaction: async (fn:any)=>fn({$executeRaw:async()=>0,$queryRaw:async()=>[{id:'event-id'}],notificationOutbox:{findFirst:async()=>({id:'event-id',attempts:0}),findUniqueOrThrow:async()=>({id:'event-id',attempts:0}),findUnique:async()=>({id:'event-id',attempts:0,processedAt:null}),update:updateMany},notification:{upsert:async()=>{throw new Error('synthetic failure')}}}),
      notificationOutbox:{updateMany},
    } as unknown as PrismaClient;
    await expect(processOneOutbox(db)).rejects.toThrow('synthetic failure');
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{id:'event-id'},data:expect.objectContaining({attempts:1,nextAttemptAt:expect.any(Date)})}));
  });
  it('can process a retried event without creating a second notification', async () => {
    let fail=true; let processed=false; const delivered=new Set<string>();
    const event={attempts:0,id:'event-id',recipientId:'user-id',kind:'TEST',severity:'LOW',title:'Test',message:'Test',resourceType:'TEST',resourceId:'resource-id',relevantAt:null,suggestedAction:null};
    const db={
      $transaction:async(fn:any)=>fn({$executeRaw:async()=>0,$queryRaw:async()=>processed?[]:[{id:event.id}],notificationOutbox:{findFirst:async()=>({id:'event-id',attempts:0}),findUniqueOrThrow:async()=>event,update:async({data}:any)=>{if(data.processedAt)processed=true}},notification:{upsert:async()=>{if(fail){fail=false;throw new Error('temporary')}delivered.add(event.id)}}}),
      notificationOutbox:{updateMany:vi.fn().mockResolvedValue({count:1})},
    } as unknown as PrismaClient;
    await expect(processOneOutbox(db)).rejects.toThrow('temporary');
    expect(await processOneOutbox(db)).toBe(true);
    expect(await processOneOutbox(db)).toBe(false);
    expect(delivered.size).toBe(1);
  });
});

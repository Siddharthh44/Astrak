import {describe,it,expect} from 'vitest';
import {retryDelayMs,OUTBOX_MAX_ATTEMPTS} from '../src/notifications/outbox.js';
describe('Bounded outbox retry policy',()=>{
 it('backs off exponentially and caps delay',()=>{expect([1,2,3,8,100].map(retryDelayMs)).toEqual([60000,120000,240000,3600000,3600000]);expect(OUTBOX_MAX_ATTEMPTS).toBe(8)});
});

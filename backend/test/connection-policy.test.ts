import {describe,it,expect} from 'vitest';
import {runtimeDatabaseUrl} from '../src/db/connection-policy.js';
describe('runtime connection budgets',()=>{
 it('preserves TLS and existing options while applying explicit budgets',()=>{
  const raw='postgresql://synthetic:synthetic@localhost/test?sslmode=require&connection_limit=8';
  const result=new URL(runtimeDatabaseUrl(raw,{connectionLimit:2,poolTimeout:5,connectTimeout:3}));
  expect(result.searchParams.get('sslmode')).toBe('require');
  expect(result.searchParams.get('connection_limit')).toBe('2');
  expect(result.searchParams.get('pool_timeout')).toBe('5');
  expect(result.searchParams.get('connect_timeout')).toBe('3');
  expect(raw).toContain('connection_limit=8');
 });
 it('retains configured URL budgets when overrides are absent',()=>expect(new URL(runtimeDatabaseUrl('postgresql://localhost/test?pool_timeout=7',{})).searchParams.get('pool_timeout')).toBe('7'));
 it('rejects unlimited or fractional overrides',()=>{for(const value of [0,-1,1.5,Infinity])expect(()=>runtimeDatabaseUrl('postgresql://localhost/test',{connectionLimit:value})).toThrow('positive integers');});
});

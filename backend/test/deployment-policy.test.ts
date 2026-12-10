import {describe,it,expect} from 'vitest';import {validateDeploymentEnvironment as validate} from '../src/config/deployment-policy.js';
const dev={NODE_ENV:'test',DATABASE_URL:'postgresql://synthetic@127.0.0.1:5433/astrak_test',APP_ORIGINS:'http://localhost:5173'};
const prod={NODE_ENV:'production',DATABASE_URL:'postgresql://synthetic@dev-pooler.example.test/astrak?sslmode=require',DIRECT_URL:'postgresql://synthetic@dev.example.test/astrak?sslmode=verify-full',APP_ORIGINS:'https://app.example.test'};
describe('Deployment configuration guards',()=>{
 it('preserves local testing configuration',()=>expect(()=>validate(dev)).not.toThrow());
 it('accepts secure runtime configuration without a migration secret',()=>{expect(()=>validate(prod)).not.toThrow();expect(()=>validate({...prod,DIRECT_URL:undefined})).not.toThrow()});
 it('rejects defaults, wildcard/path origins and missing TLS/direct migration configuration',()=>{for(const patch of [{APP_ORIGINS:'http://localhost:5173'},{APP_ORIGINS:'https://*.example.test'},{APP_ORIGINS:'https://app.example.test/path'},{APP_ORIGINS:''},{DATABASE_URL:'postgresql://synthetic@dev.example.test/astrak'},{DIRECT_URL:'postgresql://synthetic@dev-pooler.example.test/astrak?sslmode=require'}])expect(()=>validate({...prod,...patch})).toThrow()});
 it('rejects malformed database values without exposing the supplied value',()=>{const secret='invalid-sensitive-credential';try{validate({...dev,DATABASE_URL:secret});throw new Error('Expected rejection')}catch(error){expect(String(error)).not.toContain(secret)}});
});

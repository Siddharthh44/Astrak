import { env } from '../config/env.js';
import { forbidden } from '../http/errors.js';
export const normalizeEmail=(email:string)=>email.trim().toLowerCase();
export function corporateDomains(value:string):string[]{
 const domains=value.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 if(domains.some(d=>! /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)))throw new Error('Corporate email domains must be exact DNS domains without wildcards or URLs.');
 return [...new Set(domains)];
}
export function assertCorporateEmail(email:string,configured=env.CORPORATE_EMAIL_DOMAINS){
 const domains=corporateDomains(configured),normalized=normalizeEmail(email);
 if(!domains.length||normalized.split('@').length!==2||!domains.includes(normalized.split('@')[1]!))throw forbidden('Email domain is not approved for corporate provisioning.');
}
// No public claim-to-account linker exists. A future trusted adapter must validate
// issuer, subject, audience, signature, expiry, verified email, tenant, state,
// nonce and PKCE before explicitly approved linking to a provisioned account.

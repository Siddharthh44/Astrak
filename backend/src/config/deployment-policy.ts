export function validateDeploymentEnvironment(value:{NODE_ENV:string;DATABASE_URL:string;DIRECT_URL?:string;APP_ORIGINS:string}){
 const parse=(raw:string)=>{try{const u=new URL(raw);if(!['postgresql:','postgres:'].includes(u.protocol)||!u.hostname||u.pathname==='/')throw new Error();return u}catch{throw new Error('Database connection configuration must be a valid PostgreSQL URL with a database name.')}};
 const database=parse(value.DATABASE_URL);const direct=value.DIRECT_URL?parse(value.DIRECT_URL):null;
 const origins=value.APP_ORIGINS.split(',').map(x=>x.trim()).filter(Boolean);
 if(!origins.length)throw new Error('At least one explicit application origin is required.');
 for(const origin of origins){let u:URL;try{u=new URL(origin)}catch{throw new Error('Application origins must be exact HTTP(S) origins.')}if(!['http:','https:'].includes(u.protocol)||u.origin!==origin||u.username||u.password||u.hostname.includes('*'))throw new Error('Application origins must be exact HTTP(S) origins.');if(value.NODE_ENV==='production'&&(u.protocol!=='https:'||['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw new Error('Production application origins must use approved non-loopback HTTPS origins.');}
 if(value.NODE_ENV==='production'){
  for(const u of [database,...(direct ? [direct] : [])]){if(['localhost','127.0.0.1','[::1]'].includes(u.hostname)||!['require','verify-ca','verify-full'].includes(u.searchParams.get('sslmode')??''))throw new Error('Production database connections must be non-loopback and explicitly require TLS.');}
  if(direct?.hostname.includes('-pooler.'))throw new Error('Migration connection must use the direct database endpoint.');
 }
}

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
const read = (name: string) => JSON.parse(readFileSync(resolve(process.cwd(), '..', name), 'utf8'));
describe('Vercel service configuration', () => {
  it('routes API paths before the frontend and preserves the Express API prefix', () => {
    const config = read('vercel.json');
    expect(config.services.backend.entrypoint).toBe('api/index.ts');
    expect(config.rewrites[0]).toEqual({source:'/api',destination:{service:'backend'}});
    expect(config.rewrites[1]).toEqual({source:'/api/(.*)',destination:{service:'backend'}});
    expect(config.rewrites[2]).toEqual({source:'/(.*)',destination:{service:'frontend'}});
    expect(config.services.frontend.routes).toEqual([{handle:'filesystem'}, {src:'/.*',dest:'/index.html'}]);
  });
  it('provides a frontend SPA fallback and a Prisma-generating backend build', () => {
    expect(read('frontend/vercel.json').rewrites).toContainEqual({source:'/(.*)',destination:'/index.html'});
    const backend = JSON.parse(readFileSync(resolve(process.cwd(),'package.json'),'utf8'));
    expect(backend.scripts.build).toMatch(/prisma generate/);
    expect(backend.scripts.build).not.toMatch(/migrate/);
  });
});
import request from 'supertest';
import { createApp } from '../src/app.js';
import type { AstrakRepository } from '../src/auth/repository.js';

describe('Express API routing without a database', () => {
  it('keeps the /api/v1 path and returns an API 404 for unknown routes', async () => {
    const app = createApp({ repository: {} as AstrakRepository, databaseReady: async () => {} });
    const live = await request(app).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.body).toEqual({status:'ok'});
    const missing = await request(app).get('/api/v1/not-a-route');
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
  });
});

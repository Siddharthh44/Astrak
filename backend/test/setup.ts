process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgresql://astrak:astrak@127.0.0.1:5432/astrak_test?schema=public';
process.env.SESSION_COOKIE_SECURE ??= 'false';

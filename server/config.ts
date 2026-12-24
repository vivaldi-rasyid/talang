const local = {
  MONGO_URL: 'mongodb://127.0.0.1:27018/?directConnection=true',
  PUBLIC_URL: 'http://localhost:3200',
  KRAN_URL: 'http://localhost:3202',
  KRAN_KEY: 'local-only-key',
  KRAN_WEBHOOK_SECRET: 'local-only-webhook-secret',
  INTERNAL_SECRET: 'local-only-internal-secret',
};

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: Record<string, string | undefined> = process.env) {
  const production = env.NODE_ENV === 'production';
  const need = (name: keyof typeof local) => {
    const value = env[name] || (production ? '' : local[name]);
    if (!value) throw new Error(`Set ${name}. There is no default in production.`);
    return value;
  };
  const publicUrl = need('PUBLIC_URL').replace(/\/$/, '');
  return {
    port: Number(env.PORT || 3201),
    mongoUrl: need('MONGO_URL'),
    dbName: env.DB_NAME || 'talang',
    publicUrl,
    secureCookies: publicUrl.startsWith('https://'),
    /** How many proxies in front of the app may be trusted to report the visitor's address. */
    trustProxy: Number(env.TRUST_PROXY || 0),
    kran: { url: need('KRAN_URL').replace(/\/$/, ''), key: need('KRAN_KEY'), webhookSecret: need('KRAN_WEBHOOK_SECRET') },
    internalSecret: need('INTERNAL_SECRET'),
    /** Any service that speaks the common "chat completions" format. Without it, drafts are read by plain rules. */
    ai: env.AI_BASE_URL && env.AI_API_KEY && env.AI_MODEL
      ? { url: env.AI_BASE_URL.replace(/\/$/, ''), key: env.AI_API_KEY, model: env.AI_MODEL }
      : null,
    logging: env.LOG !== 'off',
    /** Off in tests, where jobs are run by hand. */
    worker: env.WORKER !== 'off',
  };
}

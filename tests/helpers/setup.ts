import crypto, { type ScryptOptions } from 'node:crypto';

// The suite also runs inside the Vercel build, where these are set: the database
// ones point at the real database, the others change URLs, cookies and checks.
for (const name of [
  'DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'PGLITE_DIR',
  'APP_URL',
  'SETUP_CODE',
  'VERCEL_URL',
  'VERCEL_PROJECT_PRODUCTION_URL',
  'VERCEL_ENV',
  'HEALTH_KEY',
  'PHOTO_STORAGE_MB',
  'REQUESTS_GITHUB_REPO',
  'REQUESTS_GITHUB_TOKEN',
  'DEMO_BANNER',
  'DEMO_PUBLIC',
  'DEMO_PW_OWNER',
  'DEMO_PW_FRONTDESK',
  'DEMO_PW_PHARMACY',
  'DEMO_PW_LAB',
  'DEMO_PW_DOCTOR',
]) {
  delete process.env[name];
}

// Working out the key of a password is slow on purpose, and a test file asks for the same
// one again and again. Each different key is still made once per file, by the real scrypt
// at its real cost; after that the file gets a copy.
const { scrypt } = crypto;
const keys = new Map<string, Promise<Buffer>>();
Object.assign(crypto, {
  scrypt(
    password: string,
    salt: Buffer,
    length: number,
    options: ScryptOptions,
    done: (error: Error | null, key?: Buffer) => void
  ) {
    const id = JSON.stringify([password, salt.toString('base64'), length, options]);
    let key = keys.get(id);
    if (!key) {
      const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
      scrypt(password, salt, length, options, (error, made) =>
        error ? reject(error) : resolve(made)
      );
      keys.set(id, promise);
      key = promise;
    }
    key.then((made) => done(null, Buffer.from(made)), done);
  },
});

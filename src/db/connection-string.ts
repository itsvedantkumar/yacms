const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const PROTOCOLS = ['postgres:', 'postgresql:'];

/**
 * The address to connect to. Without `sslmode`, `pg` would talk to a server on the
 * internet unencrypted and say nothing, so anywhere but this computer the connection is
 * encrypted and the server's certificate checked. `sslmode=disable` turns that off, for a
 * database on a private network.
 */
export function connectionStringFor(databaseUrl: string): string {
  const url = parse(databaseUrl);
  const isOptedOut = url.searchParams.get('sslmode') === 'disable';
  if (isLocalDatabase(databaseUrl) || isOptedOut) return databaseUrl;
  url.searchParams.set('sslmode', 'verify-full');
  return url.href;
}

/** Whether `pg` would connect to this computer: `?host=` wins over the usual place. */
export function isLocalDatabase(databaseUrl: string): boolean {
  const url = parse(databaseUrl);
  const host = url.searchParams.getAll('host').at(-1) || url.hostname;
  return LOCAL_HOSTS.includes(host);
}

/** The error of `new URL` quotes the whole address, and with it the password. */
function parse(databaseUrl: string): URL {
  const url = URL.canParse(databaseUrl) ? new URL(databaseUrl) : null;
  if (url && PROTOCOLS.includes(url.protocol)) return url;
  throw new Error(
    'The database address is not valid. In the password, write # / ? and @ as %23 %2F %3F and %40.'
  );
}

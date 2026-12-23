const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The address to connect to. Without `sslmode`, `pg` would talk to a server on the
 * internet unencrypted and say nothing, so anywhere but this computer the connection is
 * encrypted and the server's certificate checked. `sslmode=disable` turns that off, for a
 * database on a private network.
 */
export function connectionStringFor(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  const isOptedOut = url.searchParams.get('sslmode') === 'disable';
  if (LOCAL_HOSTS.includes(url.hostname) || isOptedOut) return databaseUrl;
  url.searchParams.set('sslmode', 'verify-full');
  return url.href;
}

export function googleConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.GOOGLE_OAUTH_ORIGIN) {
    try {
      if (new URL(env.NEXTAUTH_URL || '').origin !== new URL(env.GOOGLE_OAUTH_ORIGIN).origin) return false;
    } catch {
      return false;
    }
  }
  return Boolean(
    env.GOOGLE_CLIENT_ID?.trim() &&
    env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

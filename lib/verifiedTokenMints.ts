export function verifiedTokenMints(tokens: unknown): string[] {
  if (!Array.isArray(tokens)) throw new Error('Invalid token directory');
  return tokens.filter(token => token?.isVerified === true && typeof token.id === 'string'
    && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(token.id)).map(token => token.id);
}

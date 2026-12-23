/** Files that usually keep keys. They are neither offered nor sent to an AI. */
export function isSecretFile(path: string): boolean {
  const name = path.split('/').at(-1)!.toLowerCase();
  if (/^\.env(?:\..+)?$/.test(name)) return !/\.(?:example|sample|template|dist)$/.test(name);
  return /\.(?:pem|key|pfx|p12|jks|keystore|kdbx)$/.test(name) || /^id_(?:rsa|dsa|ecdsa|ed25519)$/.test(name) || /^(?:\.npmrc|\.netrc|\.pypirc|\.git-credentials|credentials(?:\.\w+)?|secrets?\.(?:json|ya?ml|toml))$/.test(name);
}

export function isTestFile(path: string): boolean {
  const parts = path.split('/');
  const name = parts.pop()!;
  return (
    parts.some((part) => /^(?:tests?|__tests__|specs?|e2e|.+[._-]tests?|.+\.Tests)$/i.test(part)) ||
    /[._-](?:test|spec)s?\.[a-z]+$/i.test(name) ||
    /(?:Tests?|Spec|IT)\.(?:java|kt|cs|vb|fs|scala|groovy|php|swift)$/.test(name) ||
    /^(?:test_.*|conftest)\.py$/i.test(name)
  );
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_PATTERN =
  /^\$pbkdf2-sha256\$100000\$([a-f0-9]{32})\$([a-f0-9]{64})$/;
const LEGACY_HASH_PATTERN = /^(?:\$argon2(?:id|i|d)\$|\$2[aby]\$)/;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  );
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) =>
    Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  );
}

async function derivePasswordKey(
  password: string,
  salt: Uint8Array
): Promise<Uint8Array> {
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
    },
    key,
    256
  );
  return new Uint8Array(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePasswordKey(password, salt);
  return `$pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(derived)}`;
}

export function isSupportedPasswordHash(hash: string): boolean {
  if (PBKDF2_HASH_PATTERN.test(hash)) {
    return true;
  }
  return (
    typeof Bun !== "undefined" &&
    Boolean(Bun.password) &&
    LEGACY_HASH_PATTERN.test(hash)
  );
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  const match = PBKDF2_HASH_PATTERN.exec(hash);
  if (match) {
    const expected = fromHex(match[2]);
    const actual = await derivePasswordKey(password, fromHex(match[1]));
    let difference = 0;
    for (let index = 0; index < expected.length; index += 1) {
      difference |= expected[index] ^ actual[index];
    }
    return difference === 0;
  }

  if (
    typeof Bun !== "undefined" &&
    Bun.password &&
    LEGACY_HASH_PATTERN.test(hash)
  ) {
    return Bun.password.verify(password, hash);
  }

  return false;
}

import { argon2id, argon2Verify, bcryptVerify } from "hash-wasm";

export async function hashPassword(password: string): Promise<string> {
  if (typeof Bun !== "undefined" && Bun.password) {
    return Bun.password.hash(password, { algorithm: "argon2id" });
  }

  return argon2id({
    password,
    salt: crypto.getRandomValues(new Uint8Array(16)),
    parallelism: 1,
    iterations: 2,
    memorySize: 19_456,
    hashLength: 32,
    outputType: "encoded",
  }) as Promise<string>;
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (hash.startsWith("$argon2")) {
    if (typeof Bun !== "undefined" && Bun.password) {
      return Bun.password.verify(password, hash);
    }
    return argon2Verify({ password, hash });
  }
  if (/^\$2[aby]\$/.test(hash)) {
    return bcryptVerify({ password, hash });
  }
  return false;
}

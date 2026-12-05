import crypto from "node:crypto";

const ALG = "aes-256-gcm";

/** Seals provider keys with AES-256-GCM. The passphrase never leaves the machine; stores only ever see ciphertext. */
export class Vault {
  constructor(key) {
    this.key = key;
  }
  static newSalt() {
    return crypto.randomBytes(16).toString("base64");
  }
  static derive(passphrase, saltB64) {
    const key = crypto.scryptSync(String(passphrase), Buffer.from(saltB64, "base64"), 32, {
      N: 1 << 15,
      r: 8,
      p: 1,
      maxmem: 128 * 1024 * 1024,
    });
    return new Vault(key);
  }
  /** aad binds a ciphertext to the record it belongs to, so it cannot be copied onto another record */
  seal(plain, aad = "") {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv(ALG, this.key, iv);
    c.setAAD(Buffer.from(String(aad)));
    const ct = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
    return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
  }
  open(sealed, aad = "") {
    const [v, iv, tag, ct] = String(sealed).split(":");
    if (v !== "v1" || !iv || !tag || !ct) throw new Error("unsupported ciphertext");
    const d = crypto.createDecipheriv(ALG, this.key, Buffer.from(iv, "base64"));
    d.setAAD(Buffer.from(String(aad)));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  }
}

export const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

export function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export const newClientKey = () => "hx-" + crypto.randomBytes(24).toString("base64url");
export const newSecret = () => crypto.randomBytes(32).toString("base64url");

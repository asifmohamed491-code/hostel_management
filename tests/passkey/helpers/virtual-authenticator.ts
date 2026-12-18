// tests/passkey/helpers/virtual-authenticator.ts
//
// A software WebAuthn authenticator for tests. It produces the same JSON a browser's
// navigator.credentials.create()/get() would hand to @simplewebauthn/browser, so the server-side
// verification code is exercised with real signatures, real authenticator data and real CBOR -
// not mocks. Every knob a test needs to simulate an attack is exposed (wrong origin, wrong RP,
// missing user verification, foreign key, counter values, backup flags...).
import crypto from "crypto";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { cborEncode } from "./cbor";

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_BE = 0x08;
const FLAG_BS = 0x10;
const FLAG_AT = 0x40;

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const sha256 = (data: Uint8Array | string) => crypto.createHash("sha256").update(data).digest();

export interface VirtualAuthenticatorOptions {
  rpId: string;
  origin: string;
  /** BE flag (credential can be synced) */
  backupEligible?: boolean;
  /** BS flag (credential is currently backed up) */
  backedUp?: boolean;
  /** Counter the authenticator reports on its first assertion is `counter + 1` (default 0). */
  counter?: number;
  /** Authenticators that never count always report 0 (many platform authenticators). */
  zeroCounter?: boolean;
  /** WebAuthn transport hints reported during registration (default ["internal"]). */
  transports?: string[];
}

export interface CeremonyOverrides {
  challenge: string;
  origin?: string;
  rpId?: string;
  userVerified?: boolean;
  userPresent?: boolean;
  clientDataType?: string;
  /** Force a specific counter value in the assertion. */
  counter?: number;
  /** Override BE/BS flags for this ceremony only (e.g., simulate backup state flipping later). */
  backupEligible?: boolean;
  backedUp?: boolean;
  /** Sign with a different private key (simulates a forged assertion). */
  signWith?: crypto.KeyObject;
}

export class VirtualAuthenticator {
  readonly credentialId: Buffer = crypto.randomBytes(32);
  readonly keyPair = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  private counter: number;

  constructor(readonly options: VirtualAuthenticatorOptions) {
    this.counter = options.counter ?? 0;
  }

  get credentialIdB64u(): string {
    return b64u(this.credentialId);
  }

  private flags(o: { up?: boolean; uv?: boolean; attested?: boolean; be?: boolean; bs?: boolean }): number {
    let flags = 0;
    if (o.up ?? true) flags |= FLAG_UP;
    if (o.uv ?? true) flags |= FLAG_UV;
    if (o.be ?? this.options.backupEligible) flags |= FLAG_BE;
    if (o.bs ?? this.options.backedUp) flags |= FLAG_BS;
    if (o.attested) flags |= FLAG_AT;
    return flags;
  }

  private cosePublicKey(): Buffer {
    const jwk = this.keyPair.publicKey.export({ format: "jwk" });
    const map = new Map<number, Buffer | number>([
      [1, 2], // kty: EC2
      [3, -7], // alg: ES256
      [-1, 1], // crv: P-256
      [-2, Buffer.from(jwk.x as string, "base64url")],
      [-3, Buffer.from(jwk.y as string, "base64url")],
    ]);
    return cborEncode(map as never);
  }

  private clientData(type: string, o: CeremonyOverrides): Buffer {
    return Buffer.from(
      JSON.stringify({
        type,
        challenge: o.challenge,
        origin: o.origin ?? this.options.origin,
        crossOrigin: false,
      }),
      "utf8"
    );
  }

  private counterBuffer(value: number): Buffer {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(value >>> 0, 0);
    return b;
  }

  /** What navigator.credentials.create() would return (attestation "none"). */
  createRegistration(o: CeremonyOverrides): RegistrationResponseJSON {
    const rpIdHash = sha256(o.rpId ?? this.options.rpId);
    const credentialData = Buffer.concat([
      Buffer.alloc(16), // AAGUID (all zero, as for "none" attestation)
      Buffer.from([this.credentialId.length >> 8, this.credentialId.length & 0xff]),
      this.credentialId,
      this.cosePublicKey(),
    ]);
      const authData = Buffer.concat([
      rpIdHash,
      Buffer.from([
        this.flags({ up: o.userPresent, uv: o.userVerified, attested: true, be: o.backupEligible, bs: o.backedUp }),
      ]),
      this.counterBuffer(this.options.zeroCounter ? 0 : this.counter),
      credentialData,
    ]);
    const attestationObject = cborEncode(
      new Map<string, unknown>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]) as never
    );

    return {
      id: this.credentialIdB64u,
      rawId: this.credentialIdB64u,
      type: "public-key",
      response: {
        clientDataJSON: b64u(this.clientData(o.clientDataType ?? "webauthn.create", o)),
        attestationObject: b64u(attestationObject),
        transports: (this.options.transports ?? ["internal"]) as RegistrationResponseJSON["response"]["transports"],
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  }

  /** What navigator.credentials.get() would return. */
  createAssertion(o: CeremonyOverrides): AuthenticationResponseJSON {
    let counterValue: number;
    if (o.counter !== undefined) counterValue = o.counter;
    else if (this.options.zeroCounter) counterValue = 0;
    else counterValue = ++this.counter;

    const authData = Buffer.concat([
      sha256(o.rpId ?? this.options.rpId),
      Buffer.from([this.flags({ up: o.userPresent, uv: o.userVerified, be: o.backupEligible, bs: o.backedUp })]),
      this.counterBuffer(counterValue),
    ]);
    const clientDataJSON = this.clientData(o.clientDataType ?? "webauthn.get", o);
    const signature = crypto.sign("sha256", Buffer.concat([authData, sha256(clientDataJSON)]), {
      key: o.signWith ?? this.keyPair.privateKey,
      dsaEncoding: "der",
    });

    return {
      id: this.credentialIdB64u,
      rawId: this.credentialIdB64u,
      type: "public-key",
      response: {
        clientDataJSON: b64u(clientDataJSON),
        authenticatorData: b64u(authData),
        signature: b64u(signature),
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  }
}

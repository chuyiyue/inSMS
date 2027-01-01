// Delete guard for Google Voice inbox addresses (0.2.68).
// A primary address or one that is still enabled is refused. A disabled
// non-primary address is soft-deleted: the binding is revoked, a tombstone
// reserves the address, and historical messages stay.
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SESSION_COOKIE, sha256Hex } from "../src/auth";
import { seedAdmin } from "./seed-admin";
import worker from "../src/index";
import { MESSAGES } from "../public/i18n.js";

const ORIGIN = "https://gv-delete.test";
const ADMIN_PASSWORD = "change-me-please";
const DOMAIN = "1791147.xyz";
const DOMAIN_ID = "gvdel-domain";

let mf: Miniflare;
let db: D1Database;
let adminCookie = "";
let adminId = "";

function env(): Env {
  return { DB: db, RETENTION_DAYS: "90" } as Env;
}

function ctx(): ExecutionContext & { drain(): Promise<void> } {
  const pending: Promise<unknown>[] = [];
  return {
    waitUntil(promise: Promise<unknown>) { pending.push(promise); },
    async drain() { await Promise.all(pending.splice(0)); },
  } as ExecutionContext & { drain(): Promise<void> };
}

async function call(
  path: string,
  init: RequestInit = {},
  session = adminCookie,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = new Headers(init.headers);
  if (session) headers.set("cookie", session);
  const context = ctx();
  const fetchWorker = worker.fetch as unknown as (r: Request, e: Env, c: ExecutionContext) => Promise<Response>;
  const response = await fetchWorker(new Request(`${ORIGIN}${path}`, { ...init, headers }), env(), context);
  await context.drain();
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) as Record<string, unknown> : {} };
}

function post(body: unknown): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

function patch(body: unknown): RequestInit {
  return { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

async function login(): Promise<void> {
  const fetchWorker = worker.fetch as unknown as (r: Request, e: Env, c: ExecutionContext) => Promise<Response>;
  const raw = await fetchWorker(
    new Request(`${ORIGIN}/api/v1/auth/login`, post({ username: "admin", password: ADMIN_PASSWORD })),
    env(),
    ctx(),
  );
  expect(raw.status).toBe(200);
  const match = new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(raw.headers.get("set-cookie") ?? "");
  expect(match?.[1]).toBeTruthy();
  adminCookie = `${SESSION_COOKIE}=${match![1]}`;
}

async function insertAddress(input: {
  id: string;
  address: string;
  deviceId: string;
  primary?: boolean;
  enabled?: boolean;
  name?: string;
}): Promise<void> {
  const now = Date.now();
  await db.prepare(
    `INSERT INTO devices (id, user_id, name, platform, token_hash, created_at)
     VALUES (?, ?, ?, 'google-voice', ?, ?)`,
  ).bind(input.deviceId, adminId, input.name ?? input.address, `hash-${input.deviceId}`, now).run();
  await db.prepare(
    `INSERT INTO gv_device_addresses
     (id, device_id, domain_id, address, is_primary, enabled, revoked_at, created_at, updated_at, name, revision, user_id)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, ?)`,
  ).bind(
    input.id,
    input.deviceId,
    DOMAIN_ID,
    input.address,
    input.primary ? 1 : 0,
    input.enabled === false ? 0 : 1,
    now,
    now,
    input.name ?? null,
    adminId,
  ).run();
}

async function insertMessage(deviceId: string, id: string): Promise<void> {
  const now = Date.now();
  await db.prepare(
    `INSERT INTO messages (id, device_id, from_number, to_number, content, content_hash, raw_payload, received_at, created_at)
     VALUES (?, ?, '+15550100', '+15550101', 'history stays', ?, '{}', ?, ?)`,
  ).bind(id, deviceId, `hash-${id}`, now, now).run();
}

beforeAll(async () => {
  mf = new Miniflare({
    logRequests: false,
    verbose: false,
    workers: [{
      config: {
        name: "gv-address-delete",
        compatibilityDate: "2026-10-30",
        compatibilityFlags: ["nodejs_compat"],
        env: { DB: { type: "d1", id: "gv-address-delete" } },
        manifest: {
          mainModule: "index.mjs", modulesRoot: "/tmp",
          modules: { "index.mjs": { type: "esm", contents: "export default { async fetch() { return new Response('ok') } }" } },
        },
      },
    }],
  });
  db = (await mf.getD1Database("DB")) as unknown as D1Database;
  for (const name of readdirSync("migrations").filter((file) => file.endsWith(".sql")).sort()) {
    const statements = readFileSync(`migrations/${name}`, "utf8")
      .replace(/^\s*--.*$/gm, "").split(";").map((statement) => statement.trim()).filter(Boolean);
    for (const statement of statements) await db.prepare(statement).run();
  }
  const seeded = await seedAdmin(db, { username: "admin", password: ADMIN_PASSWORD });
  adminId = seeded.id;
  await login();
}, 30_000);

afterAll(async () => { await mf?.dispose(); });

beforeEach(async () => {
  await db.prepare("DELETE FROM messages").run();
  await db.prepare("DELETE FROM gv_device_addresses").run();
  await db.prepare("DELETE FROM gv_address_tombstones").run();
  await db.prepare("DELETE FROM gv_email_domains").run();
  await db.prepare("DELETE FROM devices WHERE platform = 'google-voice'").run();
  await db.prepare("DELETE FROM plugin_settings").run();
  const now = Date.now();
  await db.prepare(
    "INSERT INTO gv_email_domains (id, domain, enabled, created_at, updated_at) VALUES (?, ?, 1, ?, ?)",
  ).bind(DOMAIN_ID, DOMAIN, now, now).run();
  expect((await call("/api/plugins/google-voice/enable", post({ enabled: true }))).status).toBe(200);
});

describe("google voice address delete", () => {
  it("names the address in the confirm copy, with no period", () => {
    const panel = readFileSync("public/plugin-config-panels-gv.js", "utf8");
    expect(panel).toContain('button("gv.address.delete", "danger")');
    expect(panel).toContain('t("gv.address.deleteConfirm", { address: address.address })');
    expect(panel).toContain("danger: true");
    expect(panel).toContain('t("gv.address.empty")');
    for (const locale of ["zh-CN", "en"] as const) {
      const text = MESSAGES[locale]["gv.address.deleteConfirm"];
      expect(text).toContain("{address}");
      expect(text.includes("。"), locale).toBe(false);
      expect(text.includes("."), locale).toBe(false);
    }
  });

  it("refuses to delete a primary address", async () => {
    await insertAddress({
      id: "gvdel-primary",
      address: "smsinbox@outtw.com",
      deviceId: "gvdel-device-primary",
      primary: true,
      enabled: true,
      name: "主地址",
    });
    await insertAddress({
      id: "gvdel-primary-off",
      address: "old-primary@1791147.xyz",
      deviceId: "gvdel-device-primary-off",
      primary: true,
      enabled: false,
      name: "旧主地址",
    });

    const enabled = await call("/api/plugins/google-voice/addresses/gvdel-primary", { method: "DELETE" });
    expect(enabled.status).toBe(409);
    expect(enabled.body.code).toBe("ADDRESS_PRIMARY");
    expect(enabled.body.error).toContain("切换主地址");
    expect(enabled.body.error).toContain("禁用");

    const disabled = await call("/api/plugins/google-voice/addresses/gvdel-primary-off", { method: "DELETE" });
    expect(disabled.status).toBe(409);
    expect(disabled.body.code).toBe("ADDRESS_PRIMARY");
    expect(disabled.body.error).toContain("切换主地址");

    const still = await db.prepare(
      "SELECT id FROM gv_device_addresses WHERE revoked_at IS NULL AND id IN ('gvdel-primary', 'gvdel-primary-off')",
    ).all<{ id: string }>();
    expect(still.results.map((row) => row.id).sort()).toEqual(["gvdel-primary", "gvdel-primary-off"]);
    const tombs = await db.prepare("SELECT COUNT(*) AS total FROM gv_address_tombstones").first<{ total: number }>();
    expect(Number(tombs?.total ?? 0)).toBe(0);
  });

  it("refuses to delete an enabled address", async () => {
    const created = await call("/api/plugins/google-voice/addresses", post({
      domain_id: DOMAIN_ID,
      mode: "custom",
      local_part: "still-on",
      name: "启用中",
    }));
    expect(created.status).toBe(200);
    const address = created.body.address as { id: string; enabled: boolean };
    expect(address.enabled).toBe(true);

    const removed = await call(`/api/plugins/google-voice/addresses/${address.id}`, { method: "DELETE" });
    expect(removed.status).toBe(409);
    expect(removed.body.code).toBe("ADDRESS_ENABLED");
    expect(removed.body.error).toContain("请先禁用");

    const row = await db.prepare(
      "SELECT revoked_at, enabled FROM gv_device_addresses WHERE id = ?",
    ).bind(address.id).first<{ revoked_at: number | null; enabled: number }>();
    expect(row?.revoked_at).toBeNull();
    expect(Number(row?.enabled)).toBe(1);
    const tombs = await db.prepare("SELECT COUNT(*) AS total FROM gv_address_tombstones").first<{ total: number }>();
    expect(Number(tombs?.total ?? 0)).toBe(0);
  });

  it("deletes a disabled address and keeps history", async () => {
    await insertAddress({
      id: "gvdel-old",
      address: "legacy@1791147.xyz",
      deviceId: "gvdel-device-old",
      primary: false,
      enabled: false,
      name: "旧地址",
    });
    await insertMessage("gvdel-device-old", "gvdel-msg-1");

    const removed = await call("/api/plugins/google-voice/addresses/gvdel-old", { method: "DELETE" });
    expect(removed.status).toBe(200);

    const list = await call("/api/plugins/google-voice/addresses");
    expect(list.status).toBe(200);
    expect(list.body.addresses).toEqual([]);

    const row = await db.prepare(
      "SELECT revoked_at, enabled FROM gv_device_addresses WHERE id = 'gvdel-old'",
    ).first<{ revoked_at: number | null; enabled: number }>();
    expect(row?.revoked_at).not.toBeNull();
    expect(Number(row?.enabled)).toBe(0);

    const messages = await db.prepare("SELECT COUNT(*) AS total FROM messages WHERE device_id = 'gvdel-device-old'")
      .first<{ total: number }>();
    expect(Number(messages?.total ?? 0)).toBe(1);
    const device = await db.prepare("SELECT id FROM devices WHERE id = 'gvdel-device-old'").first<{ id: string }>();
    expect(device?.id).toBe("gvdel-device-old");
  });

  it("writes a tombstone so the address cannot be recreated", async () => {
    const created = await call("/api/plugins/google-voice/addresses", post({
      domain_id: DOMAIN_ID,
      mode: "custom",
      local_part: "retire-me",
    }));
    expect(created.status).toBe(200);
    const address = created.body.address as { id: string; address: string; device_id: string; revision: number };
    const disabled = await call(`/api/plugins/google-voice/addresses/${address.id}`, patch({
      revision: address.revision,
      enabled: false,
    }));
    expect(disabled.status).toBe(200);

    const removed = await call(`/api/plugins/google-voice/addresses/${address.id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);

    const tomb = await db.prepare(
      "SELECT address, device_id, revoked_at, address_id FROM gv_address_tombstones WHERE address = ?",
    ).bind(address.address).first<{ address: string; device_id: string; revoked_at: number; address_id: string }>();
    expect(tomb?.address).toBe("retire-me@1791147.xyz");
    expect(tomb?.device_id).toBe(address.device_id);
    expect(tomb?.address_id).toBe(address.id);
    expect(Number(tomb?.revoked_at ?? 0)).toBeGreaterThan(0);

    const again = await call("/api/plugins/google-voice/addresses", post({
      domain_id: DOMAIN_ID,
      mode: "custom",
      local_part: "retire-me",
    }));
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ADDRESS_TAKEN");
  });

  it("rejects a non-admin", async () => {
    await insertAddress({
      id: "gvdel-member-target",
      address: "member-target@1791147.xyz",
      deviceId: "gvdel-device-member",
      enabled: false,
    });
    const member = await seedAdmin(db, {
      username: "member",
      password: "member-pass-not-used",
      role: "member",
    });
    const token = "member-session-token-0123456789";
    const sessionId = await sha256Hex(token);
    const now = Date.now();
    await db.prepare(
      "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    ).bind(sessionId, member.id, now + 60_000, now).run();

    try {
      const anonymous = await call(
        "/api/plugins/google-voice/addresses/gvdel-member-target",
        { method: "DELETE" },
        "",
      );
      expect(anonymous.status).toBe(401);

      const denied = await call(
        "/api/plugins/google-voice/addresses/gvdel-member-target",
        { method: "DELETE" },
        `${SESSION_COOKIE}=${token}`,
      );
      expect(denied.status).toBe(401);
      const session = await db.prepare("SELECT id FROM sessions WHERE id = ?").bind(sessionId).first();
      expect(session).toBeNull();

      const row = await db.prepare(
        "SELECT revoked_at FROM gv_device_addresses WHERE id = 'gvdel-member-target'",
      ).first<{ revoked_at: number | null }>();
      expect(row?.revoked_at).toBeNull();
    } finally {
      await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(member.id).run();
      await db.prepare("DELETE FROM users WHERE id = ?").bind(member.id).run();
    }
  });
});

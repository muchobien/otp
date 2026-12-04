import PostalMime from "postal-mime";

const RETENTION_MS = 24 * 60 * 60 * 1000;
const CODE = /(?<![\w#&-])\d{4,8}(?![\w-])/;
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST",
  "access-control-allow-headers": "authorization",
};

type MessageRow = {
  recipient: string;
  sender: string;
  subject: string;
  code: string | null;
  received_at: number;
};

export default {
  async email(message, env) {
    const parsed = await PostalMime.parse(await new Response(message.raw).arrayBuffer());
    const subject = parsed.subject ?? "";
    const body =
      parsed.text ?? (parsed.html ?? "").replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]+>/gi, " ");
    const code = subject.match(CODE)?.[0] ?? body.match(CODE)?.[0] ?? null;
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO messages (recipient, sender, subject, code, received_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(message.to.toLowerCase(), message.from, subject, code, now),
      env.DB.prepare("DELETE FROM messages WHERE received_at < ?").bind(now - RETENTION_MS),
    ]);
  },

  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    const response = await handle(request, env);
    for (const [name, value] of Object.entries(CORS)) {
      response.headers.set(name, value);
    }
    return response;
  },
} satisfies ExportedHandler<Env>;

async function handle(request: Request, env: Env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/health") {
    return Response.json({ ok: true, name: "otp" });
  }
  if (!env.OTP_TOKEN) {
    return Response.json({ error: "OTP_TOKEN is not configured" }, { status: 500 });
  }
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const [left, right] = await Promise.all(
    [provided, env.OTP_TOKEN].map((value) =>
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  );
  if (!left || !right || !crypto.subtle.timingSafeEqual(left, right)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  if (request.method === "POST" && url.pathname === "/api/addresses") {
    const id = Array.from(
      crypto.getRandomValues(new Uint8Array(10)),
      (byte) => ALPHABET[byte % ALPHABET.length],
    ).join("");
    return Response.json(
      { address: env.ADDRESS.replace("{id}", id), createdAt: Date.now() },
      { status: 201 },
    );
  }

  if (request.method === "GET" && url.pathname === "/api/messages/latest") {
    const to = url.searchParams.get("to")?.trim().toLowerCase();
    const since = Number(url.searchParams.get("since") ?? 0);
    if (!to || !Number.isFinite(since)) {
      return Response.json({ error: "to is required and since must be a number" }, { status: 400 });
    }
    const row = await env.DB.prepare(
      "SELECT recipient, sender, subject, code, received_at FROM messages WHERE recipient = ? AND received_at >= ? ORDER BY received_at DESC, id DESC LIMIT 1",
    )
      .bind(to, since)
      .first<MessageRow>();
    if (!row) {
      return Response.json({ message: null });
    }
    return Response.json({
      message: {
        to: row.recipient,
        from: row.sender,
        subject: row.subject,
        code: row.code,
        receivedAt: row.received_at,
      },
    });
  }

  return Response.json({ error: "not found" }, { status: 404 });
}

import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { appState } from "../../db/schema.js";
import { eq } from "drizzle-orm";

async function ensureRow() {
  const existing = await db.select().from(appState).where(eq(appState.id, 1));
  if (!existing.length) {
    await db.insert(appState).values({
      id: 1,
      logs: [],
      batches: [],
      handlers: [],
      activity: [],
      notifications: [],
      inventory: [],
      formulas: [],
    });
  }
}

export default async (req: Request) => {
  try {
    await ensureRow();

    if (req.method === "GET") {
      const [row] = await db.select({ formulas: appState.formulas }).from(appState).where(eq(appState.id, 1));
      return Response.json(Array.isArray(row?.formulas) ? row.formulas : []);
    }

    if (req.method === "PUT") {
      const body = await req.json();
      const payload = Array.isArray(body) ? body : Array.isArray(body?.formulas) ? body.formulas : [];
      await db.update(appState).set({ formulas: payload, updatedAt: new Date() }).where(eq(appState.id, 1));
      return Response.json({ ok: true });
    }

    return new Response("Method not allowed", { status: 405 });
  } catch (err) {
    console.error("api-formulas error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
};

export const config: Config = {
  path: "/api/formulas",
};

import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { appState } from "../../db/schema.js";
import { eq } from "drizzle-orm";

const EMPTY_STATE = {
  logs: [],
  batches: [],
  handlers: [],
  activity: [],
  notifications: [],
  inventory: [],
  formulas: [],
};

async function ensureRow() {
  const existing = await db.select().from(appState).where(eq(appState.id, 1));
  if (!existing.length) {
    await db.insert(appState).values({ id: 1, ...EMPTY_STATE });
  }
}

export default async (req: Request) => {
  try {
    await ensureRow();

    if (req.method === "GET") {
      const [row] = await db.select().from(appState).where(eq(appState.id, 1));
      return Response.json({
        logs: row?.logs ?? [],
        batches: row?.batches ?? [],
        handlers: row?.handlers ?? [],
        activity: row?.activity ?? [],
        notifications: row?.notifications ?? [],
        inventory: row?.inventory ?? [],
        formulas: row?.formulas ?? [],
      });
    }

    if (req.method === "PUT") {
      const body = await req.json();
      const [current] = await db.select().from(appState).where(eq(appState.id, 1));
      await db.update(appState).set({
        logs: Array.isArray(body.logs) ? body.logs : current?.logs ?? [],
        batches: Array.isArray(body.batches) ? body.batches : current?.batches ?? [],
        handlers: Array.isArray(body.handlers) ? body.handlers : current?.handlers ?? [],
        activity: Array.isArray(body.activity) ? body.activity : current?.activity ?? [],
        notifications: Array.isArray(body.notifications) ? body.notifications : current?.notifications ?? [],
        inventory: Array.isArray(body.inventory) ? body.inventory : current?.inventory ?? [],
        formulas: Array.isArray(body.formulas) ? body.formulas : current?.formulas ?? [],
        updatedAt: new Date(),
      }).where(eq(appState.id, 1));
      return Response.json({ ok: true });
    }

    return new Response("Method not allowed", { status: 405 });
  } catch (err) {
    console.error("api-state error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
};

export const config: Config = {
  path: "/api/state",
};

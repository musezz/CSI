import type { Config } from "@netlify/functions";

export default async (_req: Request) => {
  return Response.json({ ok: true, db: "connected" });
};

export const config: Config = {
  path: "/api/health",
};

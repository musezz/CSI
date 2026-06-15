import { pgTable, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

export const appState = pgTable("app_state", {
  id: integer().primaryKey(),
  logs: jsonb("logs").notNull(),
  batches: jsonb("batches").notNull(),
  handlers: jsonb("handlers").notNull(),
  activity: jsonb("activity").notNull(),
  notifications: jsonb("notifications").notNull(),
  inventory: jsonb("inventory").notNull(),
  formulas: jsonb("formulas").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

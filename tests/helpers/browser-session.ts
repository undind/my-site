import { type BrowserContext, expect } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import type { Client } from "pg";

export async function seedAuthor(db: Client, id: string, password: string) {
  await db.query('INSERT INTO "user" ("id","email","name","updatedAt") VALUES ($1,$2,$3,now())', [id, `${id}@example.test`, "Test Author"]);
  await db.query('INSERT INTO "account" ("id","accountId","userId","providerId","password","updatedAt") VALUES ($1,$1,$1,$2,$3,now())', [id, "credential", await hashPassword(password)]);
}

export async function login(context: BrowserContext, baseURL: string, email: string, password: string) {
  const attempt = () => context.request.post("/api/admin/auth/sign-in/email", { data: { email, password }, headers: { Origin: baseURL } });
  let response = await attempt();
  // Better Auth allows three sign-in attempts per ten seconds per address.
  for (let tries = 0; response.status() === 429 && tries < 3; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10500));
    response = await attempt();
  }
  expect(response.ok(), `sign-in failed with ${response.status()}`).toBeTruthy();
}

export async function signIn(db: Client, context: BrowserContext, baseURL: string, id: string, password: string) {
  await seedAuthor(db, id, password);
  await login(context, baseURL, `${id}@example.test`, password);
}

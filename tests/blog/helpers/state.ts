import { createRequire } from "node:module";

export type Recorder = {
  readonly calls: unknown[][];
  mockImplementation<Args extends unknown[]>(impl: (...args: Args) => unknown): Recorder;
  mockResolvedValue(value: unknown): Recorder;
  mockRejectedValue(error: unknown): Recorder;
};

type FakeModel = Record<string, Recorder>;

export type FakePrisma = {
  $transaction: Recorder;
  $queryRaw: Recorder;
  $executeRaw: Recorder;
  blogPost: FakeModel;
  blogDraft: FakeModel;
  blogPublication: FakeModel;
  project: FakeModel;
  user: FakeModel;
};

const require = createRequire(import.meta.url);
const prismaState = require("../../helpers/stubs/prisma-state.cjs") as {
  state: {
    prisma: FakePrisma;
    log: Array<{ name: string; args: unknown[] }>;
    reset(): void;
  };
};
const authModule = require("../../helpers/stubs/auth-state.cjs") as {
  state: { user: { id: string } | null };
};
const revalidateModule = require("../../helpers/stubs/revalidate-log.cjs") as string[];
const navigationModule = require("../../helpers/stubs/navigation-state.cjs") as {
  state: { pathname: string; search: string; pushes: string[] };
};

export const AUTHOR_ID = "author-1";
export const prisma = prismaState.state.prisma;
export const queryLog = prismaState.state.log;
export const authState = authModule.state;
export const revalidatedPaths = revalidateModule;
export const navigationState = navigationModule.state;

export function resetTestState(user: { id: string } | null = { id: AUTHOR_ID }) {
  prismaState.state.reset();
  authState.user = user;
  revalidatedPaths.splice(0, revalidatedPaths.length);
  navigationState.pathname = "/";
  navigationState.search = "";
  navigationState.pushes.length = 0;
}

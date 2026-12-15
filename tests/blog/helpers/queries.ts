import { AppError } from "@/lib/db/errors";

import { prisma, queryLog } from "./state";
export const firstArg = (recorder: { calls: unknown[][] }, index = 0) => recorder.calls[index][0];
export const isAppError = (code: string, field?: string) => (error: unknown) => error instanceof AppError && error.code === code && (field === undefined || error.field === field);
export function lockablePost(post: unknown) {
  prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
  prisma.blogPost.findUnique.mockResolvedValue(post);
  prisma.blogPost.findUniqueOrThrow.mockResolvedValue(post);
}
export const callNames = () => queryLog.map((entry) => entry.name);

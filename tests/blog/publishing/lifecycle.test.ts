import "../setup/queries";

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import { archiveBlogPost, withdrawBlogEdition } from "@/lib/queries/blog";

import { callNames, firstArg, isAppError } from "../helpers/queries";
import { prisma, resetTestState } from "../helpers/state";

describe("Withdrawal and archive", () => {
  test("withdrawing touches one edition only and archiving marks every live edition in the same transaction", async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPublication.update.mockResolvedValue({});
    await withdrawBlogEdition("post-1", "ru");
    assert.deepEqual(callNames().slice(0, 2), ["$transaction", "$queryRaw"]);
    const withdraw = firstArg(prisma.blogPublication.update) as { where: unknown; data: { withdrawnAt: Date } };
    assert.deepEqual(withdraw.where, { postId_locale: { postId: "post-1", locale: "ru" } });
    assert.ok(withdraw.data.withdrawnAt instanceof Date);
    assert.equal(prisma.blogPost.update.calls.length, 0, "the parent keeps its publication date");
    assert.equal(prisma.blogPublication.updateMany.calls.length, 0, "the other edition stays live");
    assert.equal(prisma.blogDraft.updateMany.calls.length, 0, "drafts are preserved");

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.update.mockResolvedValue({});
    prisma.blogPublication.updateMany.mockResolvedValue({ count: 2 });
    await archiveBlogPost("post-1");
    assert.equal(prisma.$transaction.calls.length, 1);
    assert.deepEqual(callNames().slice(0, 2), ["$transaction", "$queryRaw"]);
    const parent = firstArg(prisma.blogPost.update) as { where: unknown; data: { archivedAt: Date } };
    assert.deepEqual(parent, { where: { id: "post-1" }, data: { archivedAt: parent.data.archivedAt } });
    assert.ok(parent.data.archivedAt instanceof Date);
    assert.equal("publishedAt" in parent.data, false, "archiving preserves the first publication date");
    assert.deepEqual(firstArg(prisma.blogPublication.updateMany), { where: { postId: "post-1", withdrawnAt: null }, data: { withdrawnAt: parent.data.archivedAt } });
    assert.equal(prisma.blogDraft.updateMany.calls.length, 0, "archiving preserves drafts");

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([]);
    await assert.rejects(archiveBlogPost("post-1"), isAppError("NOT_FOUND"));
  });
});

describe("Database failures", () => {
  test("withdraw and archive translate database failures through the shared Prisma error mapping", async () => {
    const missingRecord = new Prisma.PrismaClientKnownRequestError("Record not found", { code: "P2025", clientVersion: "7.10.0" });
    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPublication.update.mockRejectedValue(missingRecord);
    await assert.rejects(withdrawBlogEdition("post-1", "en"), isAppError("NOT_FOUND"));

    resetTestState();
    prisma.$queryRaw.mockResolvedValue([{ id: "post-1" }]);
    prisma.blogPost.update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Foreign key failed", { code: "P2003", clientVersion: "7.10.0" }));
    await assert.rejects(archiveBlogPost("post-1"), isAppError("INVALID_REFERENCE"));
    assert.equal(prisma.blogPublication.updateMany.calls.length, 0, "a failed parent update does not withdraw editions");
  });
});

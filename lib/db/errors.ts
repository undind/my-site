import { Prisma } from "@/generated/prisma/client";

export type AppErrorCode = "CONFLICT" | "NOT_FOUND" | "INVALID_REFERENCE" | "STALE_EDIT" | "DATABASE_ERROR";

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function handlePrismaError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002": {
        const adapterError = error.meta?.driverAdapterError as { cause?: { constraint?: { fields?: unknown } } } | undefined;
        const target = error.meta?.target ?? adapterError?.cause?.constraint?.fields;
        const field = Array.isArray(target) && target.includes("slug") ? "slug" : Array.isArray(target) && target.includes("featuredPosition") ? "featuredPosition" : undefined;

        throw new AppError("CONFLICT", "A record with these values already exists.", field);
      }

      case "P2025":
        throw new AppError("NOT_FOUND", "Запись или связанный объект не найден.");

      case "P2003":
        throw new AppError("INVALID_REFERENCE", "Не удалось связать запись с выбранными данными.");

      default:
        throw new AppError("DATABASE_ERROR", "Не удалось выполнить операцию с базой данных.");
    }
  }

  // Неизвестные ошибки не маскируем.
  throw error;
}

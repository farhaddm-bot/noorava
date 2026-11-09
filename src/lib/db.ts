import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// S7-P1: query logging was unconditional (every SQL statement logged in
// production too). Now gated behind NEC_DB_QUERY_LOG=1 for targeted debugging.
const queryLog = process.env.NEC_DB_QUERY_LOG === "1" ? (["query"] as const) : []

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: [...queryLog],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
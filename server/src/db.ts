import { PrismaClient } from '@prisma/client';

/** Conexão única com o Postgres (o Prisma mantém um pool). */
export const db = new PrismaClient();

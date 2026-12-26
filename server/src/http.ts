import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

z.config(z.locales.ptBR());

/** Erro com status HTTP e mensagem em português, pronta para mostrar ao usuário. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Valida dados de entrada. Inválido vira 400 com a primeira mensagem. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.message ?? 'Dados inválidos.');
  return result.data;
}

/** UUID vindo da URL. Sem isso, um id malformado viraria erro 500 no Postgres. */
export function uuidParam(v: unknown): string {
  const r = z.uuid().safeParse(v);
  if (!r.success) throw new HttpError(404, 'Mesa não encontrada.');
  return r.data;
}

/** Último middleware: erros viram JSON { error } sem vazar detalhes internos. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const status = (err as { status?: number }).status;
  if (status === 400 || status === 413) {
    res.status(status).json({ error: status === 413 ? 'Arquivo ou dados grandes demais.' : 'Requisição inválida.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Tente de novo em instantes.' });
}

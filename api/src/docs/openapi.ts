import { routeTable, type RouteDef } from '../routes/routeTable.js';

type Shape = Record<string, unknown>;

function typeSchema(spec: unknown): { schema: Record<string, unknown>; required: boolean } {
  if (Array.isArray(spec)) return { schema: { type: 'string', enum: spec }, required: false };
  if (spec !== null && typeof spec === 'object')
    return { schema: objectSchema(spec as Shape), required: true };
  const raw = String(spec);
  const optional = raw.endsWith('?');
  const base = optional ? raw.slice(0, -1) : raw;
  let schema: Record<string, unknown>;
  switch (base) {
    case 'integer':
    case 'number':
    case 'boolean':
      schema = { type: base };
      break;
    case 'date':
      schema = { type: 'string', format: 'date' };
      break;
    case 'datetime':
      schema = { type: 'string', format: 'date-time' };
      break;
    case 'integer[]':
      schema = { type: 'array', items: { type: 'integer' } };
      break;
    default:
      schema = { type: 'string' };
  }
  return { schema, required: !optional };
}

function objectSchema(shape: Shape): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, spec] of Object.entries(shape)) {
    const t = typeSchema(spec);
    properties[key] = t.schema;
    if (t.required && !Array.isArray(spec)) required.push(key);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

function operation(r: RouteDef) {
  const params: unknown[] = [...r.path.matchAll(/:(\w+)/g)].map((m) => ({
    name: m[1],
    in: 'path',
    required: true,
    schema: { type: 'integer' },
  }));
  for (const [name, spec] of Object.entries(r.query ?? {})) {
    params.push({ name, in: 'query', required: false, schema: typeSchema(spec).schema });
  }
  const secured = r.access !== 'PUBLIC';
  const roles = Array.isArray(r.access) ? r.access.join(', ') : r.access;
  const ok = r.status ?? 200;
  const responses: Record<string, unknown> = {
    [ok]: r.csv
      ? { description: 'CSV', content: { 'text/csv': { schema: { type: 'string' } } } }
      : r.pdf
        ? {
            description: 'PDF',
            content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
          }
        : {
            description: ok === 204 ? 'Без содержимого' : 'Успешно',
            ...(ok === 204
              ? {}
              : { content: { 'application/json': { schema: { type: 'object' } } } }),
          },
    '400': errorResponse('Некорректный запрос'),
    '422': errorResponse('Ошибка валидации или нарушение бизнес-правила'),
  };
  if (secured) {
    responses['401'] = errorResponse('Нет или недействителен токен');
    responses['403'] = errorResponse('Недостаточно прав');
  }
  if (r.path.includes(':')) responses['404'] = errorResponse('Не найдено');
  if (r.method !== 'get')
    responses['409'] = errorResponse('Конфликт (нет мест, занято, дубль и т.д.)');
  return {
    tags: [r.tag],
    summary: r.summary,
    description: `Доступ: ${roles}`,
    ...(secured ? { security: [{ bearerAuth: [] }] } : {}),
    ...(params.length ? { parameters: params } : {}),
    ...(r.body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: objectSchema(r.body) } },
          },
        }
      : {}),
    responses,
  };
}

export function buildOpenApi(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {
    '/health': {
      get: {
        tags: ['Служебное'],
        summary: 'Состояние сервиса (БД и Redis)',
        responses: {
          '200': { description: 'Сервис работает' },
          '503': { description: 'БД недоступна' },
        },
      },
    },
  };
  for (const r of routeTable) {
    const path = r.path.replace(/:(\w+)/g, '{$1}');
    paths[path] = { ...(paths[path] ?? {}), [r.method]: operation(r) };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'Bison Fitness API',
      version: '1.0.0',
      description: 'REST API автоматизированной информационной системы фитнес-клуба Bison Fitness.',
    },
    servers: [{ url: '/api' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} },
            },
          },
        },
      },
    },
    paths,
  };
}

import type { FastifyInstance, FastifyError } from 'fastify'

export const maxInt = 2147483647
export const integer = { type: 'integer' }
export const string = { type: 'string' }
export const nullableString = { type: 'string', nullable: true }
export function objectSchema(properties: Record<string, object>) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
}
export const emptyQuery = objectSchema({})
export const userParams = objectSchema({ userId: { type: 'string', pattern: '^[1-9][0-9]{0,9}$' } })

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field: string | null = null,
  ) {
    super(message)
  }
}

export function parseUserId(value: string) {
  if (Number(value) > maxInt)
    throw new ApiError(400, 'VALIDATION_ERROR', 'Usuario inválido.', 'userId')
  return Number(value)
}

export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof ApiError) {
      const { status, code, message, field } = error
      return reply.code(status).send({ error: { code, message, field } })
    }
    if (error.statusCode === 415) {
      return reply.code(415).send({
        error: {
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Se requiere application/json.',
          field: null,
        },
      })
    }
    if (error.validation || error.statusCode === 400 || error.statusCode === 413) {
      const field = error.validation?.[0]?.instancePath?.slice(1) || null
      return reply.code(error.statusCode === 413 ? 413 : 400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Revisá el formato y los campos de la solicitud.',
          field,
        },
      })
    }
    request.log.error({ err: error }, 'Request failed')
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'No se pudo procesar la solicitud.',
        field: null,
      },
    })
  })
}

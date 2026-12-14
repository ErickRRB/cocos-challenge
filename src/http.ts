import type { FastifyInstance, FastifyError } from 'fastify'
import { DomainError, maxInt, type DomainErrorCode } from './domain.js'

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
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'userId debe ser un entero entre 1 y 2147483647.',
      'userId',
    )
  return Number(value)
}

const domainResponses: Record<DomainErrorCode, { status: number; field: string | null }> = {
  USER_NOT_FOUND: { status: 404, field: 'userId' },
  INSTRUMENT_NOT_FOUND: { status: 404, field: 'instrumentId' },
  INSTRUMENT_NOT_TRADABLE: { status: 422, field: 'instrumentId' },
  MARKET_PRICE_UNAVAILABLE: { status: 422, field: 'instrumentId' },
  QUANTITY_OUT_OF_RANGE: { status: 422, field: 'amount' },
  IDEMPOTENCY_KEY_CONFLICT: { status: 409, field: 'Idempotency-Key' },
  INVALID_ACCOUNT_HISTORY: { status: 409, field: null },
}

function validationDetails(error: FastifyError) {
  const issue = error.validation?.[0]
  if (error.statusCode === 413)
    return { field: null, message: 'El cuerpo supera el tamaño permitido.' }
  if (!issue) return { field: null, message: 'Enviá un cuerpo JSON válido.' }

  const { keyword, params, instancePath } = issue
  if (keyword === 'additionalProperties' && typeof params.additionalProperty === 'string')
    return {
      field: params.additionalProperty,
      message: 'La solicitud contiene un campo no permitido.',
    }
  if (keyword === 'oneOf')
    return { field: 'amount', message: 'Enviá quantity o amount, pero no ambos.' }
  if (keyword === 'required' && typeof params.missingProperty === 'string') {
    const field = params.missingProperty
    if (field === 'price') return { field, message: 'Las órdenes LIMIT requieren un precio.' }
    if (field === 'quantity' || field === 'amount')
      return { field: null, message: 'Indicá la cantidad (quantity) o el monto (amount).' }
    return { field, message: 'Falta el campo obligatorio ' + field + '.' }
  }
  if (keyword === 'not' && error.validationContext === 'body')
    return {
      field: 'price',
      message: 'Las órdenes MARKET toman el precio de mercado. Omití price.',
    }

  const field = instancePath.slice(1) || null
  switch (field) {
    case 'quantity':
    case 'userId':
    case 'instrumentId':
      return { field, message: field + ' debe ser un entero entre 1 y 2147483647.' }
    case 'side':
      return { field, message: 'side debe ser BUY o SELL.' }
    case 'type':
      return { field, message: 'type debe ser MARKET o LIMIT.' }
    case 'amount':
      return {
        field,
        message: 'Enviá amount como texto con un importe positivo y hasta dos decimales.',
      }
    case 'price':
      return {
        field,
        message: 'Enviá price como texto entre 0.01 y 99999999.99, con hasta dos decimales.',
      }
    case 'query':
      return { field, message: 'Enviá un único parámetro query con un ticker o nombre.' }
    case 'idempotency-key':
      return {
        field: 'Idempotency-Key',
        message: 'Usá de 1 a 128 letras ASCII, dígitos o caracteres . _ : - para la clave.',
      }
    default:
      return { field, message: 'El cuerpo debe ser un objeto JSON.' }
  }
}

export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof DomainError) {
      const { status, field } = domainResponses[error.code]
      return reply.code(status).send({ error: { code: error.code, message: error.message, field } })
    }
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
      return reply.code(error.statusCode === 413 ? 413 : 400).send({
        error: { code: 'VALIDATION_ERROR', ...validationDetails(error) },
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

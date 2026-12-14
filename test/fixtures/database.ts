import { createDataSource } from '../../src/db/data-source.js'

export function testDatabase() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '')
  if (
    url.pathname !== '/cocos_test' ||
    !['db-test', 'localhost', '127.0.0.1'].includes(url.hostname)
  ) {
    throw new Error('Expected a local cocos_test database')
  }
  return createDataSource(url.href)
}

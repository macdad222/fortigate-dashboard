import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeSDWan } from '../lib/fortigate/normalize'
import cases from './fixtures/fortios-sdwan.json'

// Resolve only at test time: the dashboard Docker build context contains web/ alone.
const mcpParserPath = '../../fortigate-mcp/src/sdwan.ts'

for (const { scenario, response, expected } of cases) {
  test(`FortiOS SD-WAN: ${scenario}`, async () => {
    const mcp = await import(mcpParserPath)
    assert.deepEqual(normalizeSDWan(response), expected, 'dashboard')
    assert.deepEqual(mcp.normalizeSDWan(response), expected, 'MCP')
  })
}

test('MCP still accepts legacy members arrays', async () => {
  const mcp = await import(mcpParserPath)
  const [wan] = cases[0].expected
  assert.deepEqual(mcp.normalizeSDWan({ results: [{ name: wan.name, members: [wan] }] }), [wan])
})

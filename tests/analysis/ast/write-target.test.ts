import assert from 'node:assert/strict'
import { defineTypedRule, isWriteTarget, unwrapExpression } from '../../../src'
import { run } from '../../../src/tester/vitest'

run({
  name: 'member write targets',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        MemberExpression(node) {
          assert.equal(
            isWriteTarget(node),
            sourceCode.getText(node).endsWith('.write'),
          )
        },
        ChainExpression(node) {
          assert.equal(unwrapExpression(node), node)
          assert.equal(
            unwrapExpression(node, { unwrapChain: true }).type,
            'MemberExpression',
          )
        },
      }
    },
  }),
  valid: [
    'o.write = o.read; o.write += 2; ++o.write; delete o?.write;',
    'o.read.write = o.read; use(o.read);',
    '({[o.read]: [o.write = o.read, ...o.write]} = source);',
    'for (o.write of o.read) {} for (o.write in o.read) {}',
    { code: '(o.write as number)++; o.read!;', filename: 'assignment.ts' },
  ],
  invalid: [],
})

run({
  name: 'detached member expression',
  rule: defineTypedRule({
    create() {
      return {
        MemberExpression(node) {
          assert.equal(isWriteTarget(node), true)
          // Standalone AST fragments can lack Oxlint's parent links.
          const detached = { ...node }

          Reflect.deleteProperty(detached, 'parent')
          assert.equal(isWriteTarget(detached), false)
        },
      }
    },
  }),
  valid: ['state.count++'],
  invalid: [],
})

import assert from 'node:assert/strict'
import type { Comment, PunctuatorToken } from '@oxlint/plugins'
import { expectTypeOf } from 'vitest'
import { defineTypedRule, isComment, isPunctuator } from '../../src'
import { getTokenSpan } from '../../src/source-code/tokens'
import { run } from '../../src/tester/vitest'

function matchesToken(token: PunctuatorToken, value: ';' | ','): boolean {
  if (isPunctuator(token, value)) {
    expectTypeOf(token).toEqualTypeOf<PunctuatorToken>()

    return true
  }

  expectTypeOf(token).toEqualTypeOf<PunctuatorToken>()

  return false
}

run({
  name: 'punctuator-tokens',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program(node) {
          const token = sourceCode.getLastToken(node)

          assert(isPunctuator(token))
          assert.equal(matchesToken(token, ';'), true)
          assert.equal(matchesToken(token, ','), false)
          assert.equal(isPunctuator(token, undefined), true)
          assert.equal(isPunctuator(null, ';'), false)
          assert.equal(isComment(token), false)
          assert.equal(isComment(undefined), false)
          assert(isPunctuator(token, ';'))
          expectTypeOf(token).toEqualTypeOf<PunctuatorToken & { value: ';' }>()
        },
      }
    },
  }),
  valid: ['const value = 1;'],
  invalid: [],
})

run({
  name: 'token span across lines',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program(node) {
          const first = sourceCode.getFirstToken(node)
          const last = sourceCode.getLastToken(node)

          assert(first && last)

          assert.deepEqual(getTokenSpan(first, last), {
            start: 2,
            end: 10,
            range: [2, 10],
            loc: {
              start: { line: 1, column: 2 },
              end: { line: 2, column: 4 },
            },
          })
        },
      }
    },
  }),
  valid: ['  a +\n  b;'],
  invalid: [],
})

run({
  name: 'comment-tokens',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        Program() {
          const comments = sourceCode.tokensAndComments.filter(isComment)

          expectTypeOf(comments).toEqualTypeOf<Comment[]>()
          assert.deepEqual(
            comments.map(comment => comment.type),
            ['Shebang', 'Line', 'Block', 'Block'],
          )
        },
      }
    },
  }),
  valid: [
    '#!/usr/bin/env node\n' +
      '// line comment\n' +
      'console.log(obj)\n' +
      '/* block comment */\n' +
      '/* multiline\nblock comment */',
  ],
  invalid: [],
})

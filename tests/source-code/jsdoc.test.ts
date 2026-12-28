import assert from 'node:assert/strict'
import { defineTypedRule, getDeclarationJsdoc } from '../../src'
import { getDeclarationComments } from '../../src/source-code/jsdoc'
import { run } from '../../src/tester/vitest'

run({
  name: 'declaration-jsdoc',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        FunctionDeclaration(node) {
          const docs = getDeclarationJsdoc(sourceCode, node)

          assert.equal(
            docs?.value.includes('Public function.'),
            node.id?.name === 'documented' ? true : undefined,
          )
        },
        ClassExpression(node) {
          assert.equal(
            getDeclarationJsdoc(sourceCode, node)?.value.includes(
              'Wrapped class.',
            ),
            true,
          )
        },
        ExportNamedDeclaration(node) {
          if (node.declaration) {
            assert.deepEqual(
              getDeclarationComments(sourceCode, node),
              getDeclarationComments(sourceCode, node.declaration),
            )
          } else {
            assert.equal(getDeclarationJsdoc(sourceCode, node), undefined)
            assert.deepEqual(getDeclarationComments(sourceCode, node), {
              comments: [],
              start: node.range[0],
            })
          }
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    `
    /** Public function. */
    /* Ordinary comment. */
    // Implementation note.
    export function documented() {}
  `,
    `
    /** @file-name Public function. */
    function documented() {}
    /**
     * Module description.
     * @FileOverview Utilities.
     */
    function internal() {}
    /**
     * @copyright Example
     * @license MIT
     * @preserve
     */
    function reserved() {}
  `,
    `
    /** @file This is a file description. */
    function local() {} /** This comment is on the preceding line. */
    function undocumented() {}
    /** @license MIT */
    function licensed() {}
    /**
     * @license MIT
     * @public
     * Public function.
     */
    export function documented() {}
    /** Wrapped class. */
    export default ((class Box {}) as unknown)!
    /** Re-export. */
    export { parse } from 'parser'
  `,
  ],
  invalid: [],
})

run({
  name: 'jsdoc-inside-declaration-header',
  rule: defineTypedRule({
    create({ sourceCode }) {
      return {
        ClassDeclaration(node) {
          assert.match(
            getDeclarationJsdoc(sourceCode, node)?.value ?? '',
            /Client\./u,
          )
        },
        FunctionDeclaration(node) {
          const { comments, start } = getDeclarationComments(sourceCode, node)

          assert.deepEqual(
            comments.map(comment => comment.value.trim()),
            ['* Exported function.', '* Factory.'],
          )
          assert.equal(start, sourceCode.text.indexOf('export'))
          assert.match(
            getDeclarationJsdoc(sourceCode, node)?.value ?? '',
            /Factory\./u,
          )
        },
      }
    },
  }),
  config: { languageOptions: { parserOptions: { lang: 'ts' } } },
  valid: [
    '/** Exported function. */ export /** Factory. */ function create() {}',
    '@sealed /** Client. */ export class Client {}',
  ],
  invalid: [],
})

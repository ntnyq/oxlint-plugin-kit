# ESLint adaptation

Keep the project's ESLint or typescript-eslint factory, parser, reporting API, and RuleTester. The kit's typed rule factories and tester entries target Oxlint.

For syntax-only matching, check the parser's node shape first. This JavaScript rule matches a method on any receiver and evaluates constant string expressions. Omitting scope information leaves variable keys unresolved.

For binding-sensitive rules, verify the parser's parent links and the host's scope, reference, and definition interfaces. Use project-native scope helpers when types differ. Share the path comparison and test cases across hosts. Verify fixer ranges and return types before sharing fix code.

## Match a static method name

Save this example as `legacy.test.mjs` in a project with ESLint and the kit installed. Run `node --test legacy.test.mjs`.

```js
import { RuleTester } from 'eslint'
import { getMemberCall } from 'oxlint-plugin-kit'

const rule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { legacy: 'Avoid legacy().' },
  },
  create(context) {
    return {
      CallExpression(node) {
        const call = getMemberCall(node)
        if (call?.name === 'legacy') {
          context.report({ node: call.callee.property, messageId: 'legacy' })
        }
      },
    }
  },
}

new RuleTester().run('no-legacy-method', rule, {
  valid: ['legacy()', 'client[key]()', 'const fn = client.legacy'],
  invalid: [
    { code: 'client.legacy()', errors: [{ messageId: 'legacy', column: 8 }] },
    { code: "client['leg' + 'acy']()", errors: [{ messageId: 'legacy' }] },
  ],
})
```

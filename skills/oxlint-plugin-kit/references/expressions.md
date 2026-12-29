# Expression analysis

## Check the return value of a callback factory

Suppose `jobs.register(factory)` calls the factory and expects a function back. Inspect a direct arrow or function expression, or follow a local const chain. Keep the diagnostic on the argument at the registration site.

```ts
import {
  defineTypedRule,
  findReference,
  getConstInitializer,
  getFunctionReturnExpression,
  getMemberCall,
  isConstDefinition,
  isDefinitelyNonCallable,
  isNodeOfType,
  resolveExpression,
} from 'oxlint-plugin-kit'
import type { MemberCall } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

function isRegistration(call: MemberCall | undefined) {
  return (
    call?.name === 'register'
    && call.object.type === 'Identifier'
    && call.object.name === 'jobs'
  )
}

const rule = defineTypedRule({
  meta: { messages: { result: 'Return a callable job.' } },
  create({ sourceCode, report }) {
    return {
      CallExpression(node) {
        if (!isRegistration(getMemberCall(node, sourceCode))) return
        const arg = node.arguments[0]
        if (!arg || arg.type === 'SpreadElement') return
        let factory = arg
        if (isNodeOfType(arg, 'Identifier')) {
          const variable = findReference(sourceCode, arg)?.resolved
          if (!isConstDefinition(variable?.defs[0])) return
          const init = getConstInitializer(arg, sourceCode)
          if (!init) return
          factory = resolveExpression(init, sourceCode)
        }
        if (
          !isNodeOfType(factory, 'ArrowFunctionExpression')
          && !isNodeOfType(factory, 'FunctionExpression')
        )
          return
        const result = getFunctionReturnExpression(factory)
        if (result && isDefinitelyNonCallable(result, sourceCode)) {
          report({ node: arg, messageId: 'result' })
        }
      },
    }
  },
})

run({
  name: 'callable-job',
  rule,
  valid: [
    'jobs.register(() => () => work())',
    'jobs.register(() => lookup())',
    'let make = () => 0; jobs.register(make)',
    {
      filename: 'reads.ts',
      code: 'const make = () => false; const alias = make as typeof make; jobs.register(alias)',
    },
    'other.register(() => 0)',
  ],
  invalid: [
    {
      code: 'jobs.register(function () { return 42 })',
      errors: [{ messageId: 'result', line: 1, column: 14 }],
    },
    {
      filename: 'jobs.ts',
      code: 'const make = () => false; const alias = make as () => boolean;\njobs.register(alias)',
      errors: [{ messageId: 'result', line: 2, column: 14 }],
    },
  ],
})
```

The explicit first step lets a rule inspect the reference and its declaration. For a rule that only needs the final expression, use `resolveExpression(arg, sourceCode)` directly. A const declaration alone does not establish that an initializer can be followed safely. Additional reads, execution boundaries and declaration order can stop resolution.

## Check whether an expression can be discarded

`hasSideEffect` treats a possible exception or an unknown effect conservatively. Check the original argument. Resolving an alias first could change the expression whose evaluation you are assessing. This rule reports redundant calls to a project-specific no-op named `discard`. It leaves the surrounding statement intact.

```ts
import { defineTypedRule, hasSideEffect } from 'oxlint-plugin-kit'
import { run } from 'oxlint-plugin-kit/node-tester'

const rule = defineTypedRule({
  meta: { messages: { redundant: 'This discard argument has no effects.' } },
  create({ report }) {
    return {
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'discard')
          return
        const [arg] = node.arguments
        if (
          node.arguments.length === 1
          && arg
          && arg.type !== 'SpreadElement'
          && !hasSideEffect(arg)
        ) {
          report({ node: arg, messageId: 'redundant' })
        }
      },
    }
  },
})

run({
  name: 'redundant-discard',
  rule,
  valid: ['discard(read())', 'discard(obj.value)', 'discard(...items)'],
  invalid: [
    {
      code: 'discard([1, 2])',
      errors: [{ messageId: 'redundant', line: 1, column: 8 }],
    },
  ],
})
```

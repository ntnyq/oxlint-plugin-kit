import type { ESTree } from '@oxlint/plugins'
import { getStaticPropertyName } from '../property-name'
import { isExpressionWrapper } from './nodes'

/**
 * Gets the original expression from a concise arrow or a final return preceded
 * only by directives and const declarations. Async and generator flags are
 * left to the caller since this inspects syntax, not the result of invocation.
 *
 * @param node - The function whose body to inspect.
 * @returns The expression with its original wrappers, or `undefined` when
 *   the body is absent or does not match either form.
 *
 * @example
 * ```typescript
 * import { getFunctionReturnExpression } from 'oxlint-plugin-kit'
 *
 * // Inside a FunctionDeclaration visitor for function f() { const n = 1; return n }
 * getFunctionReturnExpression(node)?.type // 'Identifier'
 * ```
 */
export function getFunctionReturnExpression(
  node: ESTree.Function | ESTree.ArrowFunctionExpression,
): ESTree.Expression | undefined {
  const { body } = node

  if (!body || body.type !== 'BlockStatement') {
    return body ?? undefined
  }

  const last = body.body.at(-1)

  if (last?.type !== 'ReturnStatement' || !last.argument) {
    return undefined
  }

  for (const statement of body.body) {
    if (statement === last) {
      break
    }

    if (
      statement.type === 'ExpressionStatement'
      && typeof statement.directive === 'string'
    ) {
      continue
    }

    if (
      statement.type !== 'VariableDeclaration'
      || statement.kind !== 'const'
    ) {
      return undefined
    }
  }

  return last.argument
}

/**
 * Follows parentheses and TypeScript wrappers around a value.
 *
 * @param node - The value whose use to inspect.
 * @param [includeChain] - Follow optional chains when checking a member's receiver.
 * @returns The expression at the use site, including any wrappers.
 */
function getWrappedExpression(
  node: ESTree.Node,
  includeChain = false,
): ESTree.Node {
  let current = node

  while (
    current.parent
    && (isExpressionWrapper(current.parent)
      || current.parent.type === 'ChainExpression')
    && current.parent.expression === current
  ) {
    if (!includeChain && current.parent.type === 'ChainExpression') {
      break
    }

    current = current.parent
  }

  return current
}

/**
 * Checks whether a node is the direct callee of a call or constructor invocation.
 *
 * @param node - The candidate callee, possibly wrapped in parentheses or TypeScript syntax.
 * @returns Whether the enclosing call or `new` expression invokes this value directly.
 *
 * @example
 * ```typescript
 * import { isImmediatelyInvoked } from 'oxlint-plugin-kit'
 *
 * // Inside an ArrowFunctionExpression visitor for (() => load())().
 * isImmediatelyInvoked(node) // true
 * ```
 */
export function isImmediatelyInvoked(node: ESTree.Node): boolean {
  const expression = getWrappedExpression(node)
  const { parent } = expression

  return (
    (parent?.type === 'CallExpression' || parent?.type === 'NewExpression')
    && parent.callee === expression
  )
}

/**
 * Follows a function value through wrappers and the final operand of a sequence.
 *
 * @param node - The inline function expression being used.
 * @returns The outer expression that supplies the same value.
 */
function getFunctionUse(node: ESTree.Node): ESTree.Node {
  let current = getWrappedExpression(node)

  while (
    current.parent?.type === 'SequenceExpression'
    && current.parent.expressions.at(-1) === current
  ) {
    current = getWrappedExpression(current.parent)
  }

  return current
}

/**
 * Checks for calls that can execute an inline function synchronously.
 *
 * @param node - The function expression to follow to its use site.
 * @returns Whether the function is invoked directly, used as a template tag,
 *   passed to a call, or invoked through a static call or apply member as a callee or tag.
 */
function isCalledFunction(node: ESTree.Node): boolean {
  const expression = getFunctionUse(node)
  const { parent } = expression

  if (parent?.type === 'CallExpression' || isImmediatelyInvoked(expression)) {
    return true
  }

  if (parent?.type === 'TaggedTemplateExpression') {
    return parent.tag === expression
  }

  if (parent?.type !== 'MemberExpression' || parent.object !== expression) {
    return false
  }

  const name = getStaticPropertyName(parent)

  if (name !== 'call' && name !== 'apply') {
    return false
  }

  // Follow nested assertions and optional chains, stopping at a comma
  // because extracting the member loses its function receiver.
  const member = getWrappedExpression(parent, true)
  const invocation = member.parent

  return (
    (invocation?.type === 'CallExpression' && invocation.callee === member)
    || (invocation?.type === 'TaggedTemplateExpression'
      && invocation.tag === member)
  )
}

/**
 * Checks for an enclosing function whose execution is deferred. Direct call
 * arguments may run synchronously, so traversal continues through them.
 * Static call and apply members can invoke the function as callees or template tags.
 * Generator bodies run on iteration. Parameter decorators run at class definition.
 *
 * @param node - The occurrence to inspect, starting at its parent.
 * @param boundary - The exclusive ancestor at which to stop.
 * @returns Whether any intervening function is declared or stored for later use.
 *
 * @example
 * ```typescript
 * import { isInsideDeferredFunction } from 'oxlint-plugin-kit'
 *
 * // For the read() call in const load = () => read().
 * isInsideDeferredFunction(call, declarator) // true
 * ```
 */
export function isInsideDeferredFunction(
  node: ESTree.Node,
  boundary: ESTree.Node,
): boolean {
  if (node === boundary) {
    return false
  }

  let decoratedFunction: ESTree.Node | null = null
  let child = node

  while (child.parent && child.parent !== boundary) {
    const parent = child.parent

    // A parameter decorator belongs to the surrounding class evaluation.
    // Skip only its method, retaining any deferred outer functions.
    if (
      child.type === 'Decorator'
      && parent.parent?.type === 'FunctionExpression'
    ) {
      decoratedFunction = parent.parent
    }

    if (parent.type === 'FunctionDeclaration') {
      return true
    }

    if (
      parent !== decoratedFunction
      && (parent.type === 'FunctionExpression'
        || parent.type === 'ArrowFunctionExpression')
    ) {
      // Calling a generator initializes parameters before its body starts.
      if (parent.generator && parent.body === child) {
        return true
      }

      if (!isCalledFunction(parent)) {
        return true
      }
    }

    child = parent
  }

  return false
}

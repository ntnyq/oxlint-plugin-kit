import type { ESTree, SourceCode } from '@oxlint/plugins'
import type { NodeOfType } from './ast'
import { unwrapExpression } from './ast'
import { findReference, getEarlierConstDefinition } from './scope-reference'

/**
 * The result of successfully evaluating an expression to a JavaScript primitive.
 */
export interface StaticValue {
  /**
   * The known value, including `undefined` for expressions such as `void 0`.
   */
  value: string | number | bigint | boolean | null | undefined
}

/**
 * Work left in a scoped evaluation, including visits to const initializers.
 */
interface ScopedEvaluation {
  remaining: number
  resolveIdentifier(
    identifier: NodeOfType<'Identifier'>,
  ): StaticValue | undefined
}

/**
 * Const aliases can amplify work and result sizes far beyond the source text.
 */
const MAX_SCOPED_STEPS = 1024
const MAX_SCOPED_STRING_LENGTH = 1_000_000
const SCOPED_BIGINT_LIMIT = 1n << 65_536n

/**
 * Evaluates BigInt arithmetic and bitwise operators with bounded result sizes.
 * Shifts and exponentiation can grow results disproportionately to the input.
 */
function getBigIntBinaryValue(
  operator: ESTree.BinaryOperator,
  left: bigint,
  right: bigint,
): StaticValue | undefined {
  switch (operator) {
    case '+':
      return { value: left + right }
    case '-':
      return { value: left - right }
    case '*':
      return { value: left * right }
    case '/':
      return right === 0n ? undefined : { value: left / right }
    case '%':
      return right === 0n ? undefined : { value: left % right }
    case '&':
      return { value: left & right }
    case '|':
      return { value: left | right }
    case '^':
      return { value: left ^ right }
    default:
      return undefined
  }
}

/**
 * Evaluates binary operators on known primitives using JavaScript coercion.
 */
function getBinaryValue(
  operator: ESTree.BinaryOperator,
  left: StaticValue['value'],
  right: StaticValue['value'],
): StaticValue | undefined {
  switch (operator) {
    case '==':
      return { value: left == right }
    case '!=':
      return { value: left != right }
    case '===':
      return { value: left === right }
    case '!==':
      return { value: left !== right }
  }

  if (
    operator === '+' &&
    (typeof left === 'string' || typeof right === 'string')
  ) {
    return { value: String(left) + String(right) }
  }

  // Keep strings and BigInts intact for the relational operators' native coercion.
  const leftOperand =
    typeof left === 'string' || typeof left === 'bigint' ? left : Number(left)
  const rightOperand =
    typeof right === 'string' || typeof right === 'bigint'
      ? right
      : Number(right)
  switch (operator) {
    case '<':
      return { value: leftOperand < rightOperand }
    case '<=':
      return { value: leftOperand <= rightOperand }
    case '>':
      return { value: leftOperand > rightOperand }
    case '>=':
      return { value: leftOperand >= rightOperand }
  }

  if (typeof left === 'bigint' || typeof right === 'bigint') {
    return typeof left === 'bigint' && typeof right === 'bigint'
      ? getBigIntBinaryValue(operator, left, right)
      : undefined
  }

  const leftNumber = Number(leftOperand)
  const rightNumber = Number(rightOperand)
  switch (operator) {
    case '+':
      return { value: leftNumber + rightNumber }
    case '-':
      return { value: leftNumber - rightNumber }
    case '*':
      return { value: leftNumber * rightNumber }
    case '/':
      return { value: leftNumber / rightNumber }
    case '%':
      return { value: leftNumber % rightNumber }
    case '**':
      return { value: leftNumber ** rightNumber }
    case '<<':
      return { value: leftNumber << rightNumber }
    case '>>':
      return { value: leftNumber >> rightNumber }
    case '>>>':
      return { value: leftNumber >>> rightNumber }
    case '&':
      return { value: leftNumber & rightNumber }
    case '|':
      return { value: leftNumber | rightNumber }
    case '^':
      return { value: leftNumber ^ rightNumber }
    default:
      return undefined
  }
}

/**
 * Evaluates supported primitive expressions, optionally following earlier const initializers.
 *
 * @param node - The AST expression to evaluate.
 * @param [sourceCode] - The current file's source code with scope access.
 * @returns An object containing the known primitive value, or `undefined`
 *   when the expression cannot be evaluated statically.
 *
 * @example
 * ```ts
 * // Inside an ExpressionStatement visitor for void 0.
 * getStaticValue(node.expression) // { value: undefined }
 * ```
 */
export function getStaticValue(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined,
): StaticValue | undefined

export function getStaticValue(node: ESTree.Expression): StaticValue | undefined

export function getStaticValue(
  node: ESTree.Expression,
  sourceCode: Pick<SourceCode, 'getScope'> | undefined = undefined,
): StaticValue | undefined {
  if (typeof sourceCode?.getScope !== 'function') {
    return evaluate(node)
  }

  const scopeSource = sourceCode
  const values = new Map<ESTree.Expression, StaticValue | undefined>()
  const evaluation: ScopedEvaluation = {
    remaining: MAX_SCOPED_STEPS,
    resolveIdentifier,
  }
  function resolveIdentifier(
    identifier: NodeOfType<'Identifier'>,
  ): StaticValue | undefined {
    const reference = findReference(scopeSource, identifier)
    const definition = getEarlierConstDefinition(
      reference?.resolved,
      identifier,
    )
    if (
      !definition ||
      definition.declarator.id !== definition.name ||
      !isWithinInitializedRegion(definition.declarator, identifier)
    ) {
      return undefined
    }
    if (!values.has(definition.init)) {
      values.set(definition.init, evaluate(definition.init, evaluation))
    }
    return values.get(definition.init)
  }

  return evaluate(node, evaluation)
}

/**
 * Requires the reference to run in the declaration's enclosing region.
 * Hoisted functions can be called before a later const is initialized.
 */
function isWithinInitializedRegion(
  declarator: ESTree.VariableDeclarator,
  identifier: NodeOfType<'Identifier'>,
): boolean {
  let region = declarator.parent.parent
  if (region?.type === 'ExportNamedDeclaration') {
    region = region.parent
  }
  for (
    let parent: ESTree.Node | null = identifier.parent;
    parent;
    parent = parent.parent
  ) {
    if (parent === region) {
      return true
    }
    if (
      parent.type === 'FunctionDeclaration' ||
      parent.type === 'WithStatement'
    ) {
      return false
    }
  }
  return false
}

/**
 * Evaluates primitive syntax with an optional identifier resolver.
 */
function evaluate(
  node: ESTree.Expression,
  evaluation?: ScopedEvaluation,
): StaticValue | undefined {
  if (evaluation && evaluation.remaining-- <= 0) {
    return undefined
  }
  const result = evaluateExpression(node, evaluation)
  const value = result?.value
  if (
    evaluation &&
    ((typeof value === 'string' && value.length > MAX_SCOPED_STRING_LENGTH) ||
      (typeof value === 'bigint' &&
        (value >= SCOPED_BIGINT_LIMIT || value <= -SCOPED_BIGINT_LIMIT)))
  ) {
    return undefined
  }
  return result
}

/**
 * Evaluates one node, keeping recursive calls inside the scoped work limit.
 */
function evaluateExpression(
  node: ESTree.Expression,
  evaluation?: ScopedEvaluation,
): StaticValue | undefined {
  const expression = unwrapExpression(node)

  switch (expression.type) {
    case 'Identifier':
      return evaluation?.resolveIdentifier(expression)
    case 'Literal':
      return 'regex' in expression ? undefined : { value: expression.value }
    case 'TemplateLiteral': {
      let text = ''
      for (const [index, quasi] of expression.quasis.entries()) {
        if (quasi.value.cooked === null) {
          return undefined
        }
        text += quasi.value.cooked

        const substitution = expression.expressions[index]
        if (substitution) {
          const result = evaluate(substitution, evaluation)
          if (!result) {
            return undefined
          }
          text += String(result.value)
        }
        if (evaluation && text.length > MAX_SCOPED_STRING_LENGTH) {
          return undefined
        }
      }
      return { value: text }
    }
    case 'UnaryExpression': {
      const result = evaluate(expression.argument, evaluation)
      if (!result) {
        return undefined
      }
      const { value } = result
      switch (expression.operator) {
        case '!':
          return { value: !value }
        case 'typeof':
          return { value: value === null ? 'object' : typeof value }
        case 'void':
          return { value: undefined }
        case '+':
          return typeof value === 'bigint'
            ? undefined
            : { value: Number(value) }
        case '-':
          return { value: typeof value === 'bigint' ? -value : -Number(value) }
        case '~':
          return { value: typeof value === 'bigint' ? ~value : ~Number(value) }
        default:
          return undefined
      }
    }
    case 'BinaryExpression': {
      if (
        expression.operator === 'in' ||
        expression.operator === 'instanceof'
      ) {
        return undefined
      }
      const left = evaluate(expression.left, evaluation)
      const right = evaluate(expression.right, evaluation)
      return (
        left &&
        right &&
        getBinaryValue(expression.operator, left.value, right.value)
      )
    }
    case 'LogicalExpression': {
      const left = evaluate(expression.left, evaluation)
      if (!left) {
        return undefined
      }
      switch (expression.operator) {
        case '&&':
          return left.value ? evaluate(expression.right, evaluation) : left
        case '||':
          return left.value ? left : evaluate(expression.right, evaluation)
        case '??':
          return left.value == null
            ? evaluate(expression.right, evaluation)
            : left
      }
    }
    case 'ConditionalExpression': {
      const test = evaluate(expression.test, evaluation)
      return (
        test &&
        evaluate(
          test.value ? expression.consequent : expression.alternate,
          evaluation,
        )
      )
    }
    default:
      return undefined
  }
}

/**
 * Checks whether evaluating an expression might produce an effect or throw.
 *
 * @param node - The AST expression to inspect.
 * @returns `false` when evaluation is known to be safe, or `true` when it
 *   may have an effect, throw, or cannot be classified.
 *
 * @example
 * ```ts
 * // Inside an ExpressionStatement visitor.
 * if (!hasSideEffect(node.expression)) {
 *   context.report({ node, message: 'This expression has no side effects.' })
 * }
 * ```
 */
export function hasSideEffect(node: ESTree.Expression): boolean {
  const expression = unwrapExpression(node)

  switch (expression.type) {
    case 'Literal':
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return false
    case 'ArrayExpression':
      return expression.elements.some(
        element =>
          element !== null &&
          (element.type === 'SpreadElement' || hasSideEffect(element)),
      )
    case 'ObjectExpression':
      return expression.properties.some(
        property =>
          property.type === 'SpreadElement' ||
          (property.computed &&
            (property.key.type === 'PrivateIdentifier' ||
              getStaticValue(property.key) === undefined)) ||
          hasSideEffect(property.value),
      )
    default:
      return getStaticValue(expression) === undefined
  }
}

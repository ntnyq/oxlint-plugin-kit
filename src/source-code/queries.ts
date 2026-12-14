import type {
  ESTree,
  Location,
  PunctuatorToken,
  SourceCode,
  Span,
} from '@oxlint/plugins'
import { getTokenSpan, isPunctuator } from './tokens'

/**
 * Checks for the opening parenthesis of a potential parameter list.
 *
 * @param token - The source token to check, which may be absent.
 * @returns Whether the token is a `(` punctuator.
 */
function isOpeningParen(token: Parameters<typeof isPunctuator>[0]): boolean {
  return isPunctuator(token, '(')
}

/**
 * Gets a function's diagnostic location, using the arrow token for arrows
 * and the header before the parameter list for other functions.
 *
 * @param node - The function or arrow function to locate.
 * @param sourceCode - The current file's Oxlint source code with token access.
 * @returns The arrow token's location, falling back to the whole arrow
 *   expression, or the non-arrow header up to the parameter list. If that
 *   opening parenthesis is unavailable, the header extends to the node's end.
 *
 * @example
 * ```typescript
 * import { getFunctionHeadLocation } from 'oxlint-plugin-kit'
 *
 * // Inside a FunctionDeclaration visitor.
 * context.report({
 *   loc: getFunctionHeadLocation(node, context.sourceCode),
 *   message: 'Review this function.',
 * })
 * ```
 */
export function getFunctionHeadLocation(
  node: ESTree.Function | ESTree.ArrowFunctionExpression,
  sourceCode: Pick<
    SourceCode,
    'getFirstToken' | 'getTokenBefore' | 'getTokenAfter'
  >,
): Location {
  if (node.type === 'ArrowFunctionExpression') {
    const arrow = sourceCode.getTokenBefore(node.body, token =>
      isPunctuator(token, '=>'),
    )

    return arrow?.loc ?? node.loc
  }

  const parent = node.parent
  const method =
    (parent?.type === 'MethodDefinition' ||
      parent?.type === 'TSAbstractMethodDefinition' ||
      (parent?.type === 'Property' &&
        (parent.method || parent.kind === 'get' || parent.kind === 'set'))) &&
    parent.value === node
      ? parent
      : undefined
  const anchor = node.typeParameters ?? node.id ?? method?.key
  const openingParen = anchor
    ? sourceCode.getTokenAfter(anchor, isOpeningParen)
    : sourceCode.getFirstToken(node, isOpeningParen)

  return {
    start: (method ?? node).loc.start,
    end:
      openingParen && openingParen.range[0] < node.range[1]
        ? openingParen.loc.start
        : node.loc.end,
  }
}

/**
 * Gets the source range including any enclosing grouping parentheses.
 *
 * @param sourceCode - The current file's source code with token access.
 * @param node - The AST node to locate.
 * @returns The original range extended over grouping parentheses. It excludes
 *   parentheses required by the surrounding syntax, such as a call's delimiters.
 *
 * @example
 * ```typescript
 * import { getParenthesizedRange } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for fn(((value))).
 * const argument = node.arguments[0]
 * if (argument) {
 *   const [start, end] = getParenthesizedRange(context.sourceCode, argument)
 *   context.sourceCode.text.slice(start, end) // '((value))'
 * }
 * ```
 */
export function getParenthesizedRange(
  sourceCode: Pick<SourceCode, 'getTokenBefore' | 'getTokenAfter'>,
  node: ESTree.Node,
): Span['range'] {
  return getParenthesizedSpan(sourceCode, node).range
}

/**
 * Restores grouping parentheses omitted from a node's span.
 *
 * @param sourceCode - Access to tokens immediately before and after the node.
 * @param node - The expression or list item whose span should include grouping parentheses.
 * @returns The span including grouping parentheses while excluding the enclosing syntax's delimiters.
 *
 * @example
 * ```typescript
 * import { getParenthesizedSpan } from './queries'
 *
 * // Inside an Identifier visitor for value in fn((value)).
 * const { range: [start, end] } = getParenthesizedSpan(context.sourceCode, node)
 * context.sourceCode.text.slice(start, end) // '(value)'
 * ```
 */
export function getParenthesizedSpan(
  sourceCode: Pick<SourceCode, 'getTokenBefore' | 'getTokenAfter'>,
  node: ESTree.Node,
): Span {
  let item = node

  while (item.parent?.type === 'ParenthesizedExpression') {
    item = item.parent
  }

  const parent = item.parent

  if (
    !parent ||
    ('params' in parent && parent.params.some(param => param === item))
  ) {
    return item
  }

  let span: Span = item
  let before = sourceCode.getTokenBefore(item)
  let after = sourceCode.getTokenAfter(item)

  while (
    isPunctuator(before, '(') &&
    isPunctuator(after, ')') &&
    before.range[0] >= parent.range[0] &&
    after.range[1] <= parent.range[1] &&
    !isParentDelimiter(parent, item, after, sourceCode, before)
  ) {
    span = getTokenSpan(before, after)
    before = sourceCode.getTokenBefore(before)
    after = sourceCode.getTokenAfter(after)
  }

  return span
}

/**
 * Recognizes parentheses owned by a surrounding statement or argument list.
 *
 * @param parent - The node that may own the parentheses.
 * @param item - The child being expanded over grouping parentheses.
 * @param close - The candidate closing parenthesis.
 * @param sourceCode - Token access for finding the keyword before the opening parenthesis.
 * @param open - The candidate opening parenthesis.
 * @returns Whether the parentheses are delimiters belonging to the parent syntax.
 */
function isParentDelimiter(
  parent: ESTree.Node,
  item: ESTree.Node,
  close: PunctuatorToken,
  sourceCode: Pick<SourceCode, 'getTokenBefore'>,
  open: PunctuatorToken,
): boolean {
  switch (parent.type) {
    case 'CallExpression':
    case 'NewExpression':
      return parent.callee !== item && close.range[1] === parent.range[1]
    case 'ImportExpression':
    case 'TSExternalModuleReference':
      return close.range[1] === parent.range[1]
    case 'IfStatement':
      return sourceCode.getTokenBefore(open)?.value === 'if'
    case 'WhileStatement':
    case 'DoWhileStatement':
      return sourceCode.getTokenBefore(open)?.value === 'while'
    case 'SwitchStatement':
      return sourceCode.getTokenBefore(open)?.value === 'switch'
    case 'WithStatement':
      return sourceCode.getTokenBefore(open)?.value === 'with'
    case 'CatchClause':
      return sourceCode.getTokenBefore(open)?.value === 'catch'
    case 'TSImportType':
      return sourceCode.getTokenBefore(open)?.value === 'import'
    default:
      return false
  }
}

/**
 * The directives and parsing problems returned by Oxlint for one file.
 */
type NativeDirectives = ReturnType<SourceCode['getDisableDirectives']>

/**
 * An individual enable or disable directive parsed by Oxlint.
 */
type NativeDirective = NativeDirectives['directives'][number]

/**
 * An Oxlint disable or enable directive with its explicit rule IDs.
 */
export interface LintDirective extends NativeDirective {
  /**
   * The trimmed rule IDs listed in the directive. An empty array applies to all rules.
   */
  ruleIds: string[]
}

/**
 * Gets Oxlint's parsed directives, their rule IDs, and any parsing problems.
 *
 * @param sourceCode - The current file's Oxlint source code with directive access.
 * @returns The parsed directives with normalized rule IDs, plus Oxlint's
 *   parsing problems.
 *
 * @example
 * ```typescript
 * import { getLintDirectives } from 'oxlint-plugin-kit'
 *
 * // Inside a Program visitor for a file beginning with `// oxlint-disable no-console`.
 * const { directives } = getLintDirectives(context.sourceCode)
 * directives[0]?.ruleIds // ['no-console']
 * ```
 */
export function getLintDirectives(
  sourceCode: Pick<SourceCode, 'getDisableDirectives'>,
): { directives: LintDirective[]; problems: NativeDirectives['problems'] } {
  const { directives, problems } = sourceCode.getDisableDirectives()

  return {
    directives: directives.map(({ type, node, value, justification }) => ({
      type,
      node,
      value,
      justification,
      ruleIds: value
        .split(',')
        .map(ruleId => ruleId.trim())
        .filter(Boolean),
    })),
    problems,
  }
}

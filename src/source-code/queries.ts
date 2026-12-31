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
    (parent?.type === 'MethodDefinition'
      || parent?.type === 'TSAbstractMethodDefinition'
      || (parent?.type === 'Property'
        && (parent.method || parent.kind === 'get' || parent.kind === 'set')))
    && parent.value === node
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
 * @param [canExpand] - Check the current span before adding each enclosing pair.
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
  canExpand?: (span: Span) => boolean,
): Span {
  let item = node

  while (item.parent?.type === 'ParenthesizedExpression') {
    if (canExpand && !canExpand(item)) {
      return item
    }

    item = item.parent
  }

  const parent = item.parent

  if (
    !parent
    || ('params' in parent && parent.params.some(param => param === item))
  ) {
    return item
  }

  let span: Span = item
  let before = sourceCode.getTokenBefore(item)
  let after = sourceCode.getTokenAfter(item)

  while (
    isPunctuator(before, '(')
    && isPunctuator(after, ')')
    && before.range[0] >= parent.range[0]
    && after.range[1] <= parent.range[1]
    && !isParentDelimiter(parent, item, after, sourceCode, before)
  ) {
    if (canExpand && !canExpand(span)) {
      break
    }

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

/**
 * Suppressions for a single rule ID or for all rules in one file.
 */
interface RuleSuppressions {
  /**
   * Exclusive end of each disabled line prefix, indexed by one-based line.
   */
  before: Map<number, number>
  /**
   * Inclusive start of each disabled line suffix, indexed by one-based line.
   */
  after: Map<number, number>
  /**
   * Alternating disable and enable offsets in source order.
   */
  boundaries: number[]
}

/**
 * Indexes by AST because Oxlint can reuse SourceCode across files.
 * The empty key holds blanket directives independently of named rules.
 */
const fileSuppressions = new WeakMap<
  ESTree.Program,
  Map<string, RuleSuppressions>
>()

/**
 * Groups parsed directives once for repeated queries in any visitor order.
 *
 * @param directives - Directives in source order.
 * @returns Line and region indexes keyed by rule ID.
 */
function createSuppressionIndex(
  directives: readonly LintDirective[],
): Map<string, RuleSuppressions> {
  const index = new Map<string, RuleSuppressions>()

  for (const { type, ruleIds, node } of directives) {
    for (const id of ruleIds.length ? ruleIds : ['']) {
      let entry = index.get(id)

      if (!entry) {
        entry = { before: new Map(), after: new Map(), boundaries: [] }
        index.set(id, entry)
      }

      if (type === 'disable-line') {
        // Later directives on the same line cover a longer prefix.
        entry.before.set(node.loc.start.line, node.range[0])
      } else if (type === 'disable-next-line') {
        // Oxlint covers the rest of the comment's end line and the next line.
        const { line } = node.loc.end

        if (!entry.after.has(line)) {
          entry.after.set(line, node.range[1])
        }

        entry.after.set(line + 1, 0)
      } else {
        // Repeated disables do not nest. Record only actual state changes.
        const disabled = entry.boundaries.length % 2 === 1

        if (disabled !== (type === 'disable')) {
          entry.boundaries.push(node.range[1])
        }
      }
    }
  }

  return index
}

/**
 * Looks up line directives and counts region boundaries at or before a node.
 *
 * @param entry - Suppressions for a rule or all rules.
 * @param node - Diagnostic anchor.
 * @returns Whether a line directive matches or the last boundary disables the rule.
 */
function isSuppressed(
  entry: RuleSuppressions | undefined,
  node: Span,
): boolean {
  if (!entry) {
    return false
  }

  const { line } = node.loc.start
  const start = node.range[0]

  if (
    start < (entry.before.get(line) ?? 0)
    || start >= (entry.after.get(line) ?? Infinity)
  ) {
    return true
  }

  let low = 0
  let high = entry.boundaries.length

  while (low < high) {
    const middle = Math.floor((low + high) / 2)

    if (entry.boundaries[middle]! <= start) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  // An odd number of transitions leaves the last disable open.
  return low % 2 === 1
}

/**
 * Checks whether a lint directive suppresses a rule at the start of a node.
 *
 * @param sourceCode - The current file's AST and directive access.
 * @param node - The node or token whose start determines the diagnostic location.
 * @param ruleId - The exact configured rule ID, including any plugin alias.
 * @returns Whether a blanket or matching rule directive covers the start.
 *
 * @example
 * ```typescript
 * import { isRuleDisabledAt } from 'oxlint-plugin-kit'
 *
 * // Inside a Property visitor, skip protected entries before sorting.
 * if (isRuleDisabledAt(context.sourceCode, node, 'custom/sort-keys')) return
 * ```
 */
export function isRuleDisabledAt(
  sourceCode: Pick<SourceCode, 'ast' | 'getDisableDirectives'>,
  node: Span,
  ruleId: string,
): boolean {
  let index = fileSuppressions.get(sourceCode.ast)

  if (!index) {
    index = createSuppressionIndex(getLintDirectives(sourceCode).directives)
    fileSuppressions.set(sourceCode.ast, index)
  }

  return (
    isSuppressed(index.get(''), node) || isSuppressed(index.get(ruleId), node)
  )
}

/**
 * Counts complete lines between two source locations in source order.
 *
 * @param left - The earlier node, token, or comment.
 * @param right - The later node, token, or comment.
 * @param sourceCode - Supply the file's lines to count only whitespace-only lines.
 * @returns The line count, or zero for adjacent, overlapping, or reversed locations.
 *
 * @example
 * ```typescript
 * import { getLinesBetween } from 'oxlint-plugin-kit'
 *
 * // For two statements separated by a comment line and a blank line.
 * getLinesBetween(left, right) // 2
 * getLinesBetween(left, right, context.sourceCode) // 1
 * ```
 */
export function getLinesBetween(
  left: Pick<ESTree.Node, 'loc'>,
  right: Pick<ESTree.Node, 'loc'>,
  sourceCode?: Pick<SourceCode, 'lines'>,
): number {
  // Locations are one-based. The left end line is the index of the next line.
  const start = left.loc.end.line
  const end = right.loc.start.line - 1

  if (!sourceCode || start >= end) {
    return Math.max(0, end - start)
  }

  const { lines } = sourceCode
  let count = 0

  for (let index = start; index < end; index++) {
    if (lines[index]?.trim() === '') {
      count++
    }
  }

  return count
}

/**
 * Checks whether a source location starts and ends on the same line.
 *
 * @param node - The node, token, or comment to inspect.
 * @returns Whether both endpoints have the same line number.
 *
 * @example
 * ```typescript
 * import { isNodeOnSingleLine } from 'oxlint-plugin-kit'
 *
 * // Inside a CallExpression visitor for send(value).
 * isNodeOnSingleLine(node) // true
 * ```
 */
export function isNodeOnSingleLine(node: Pick<ESTree.Node, 'loc'>): boolean {
  return node.loc.start.line === node.loc.end.line
}

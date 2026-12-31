import type { Comment, ESTree, SourceCode } from '@oxlint/plugins'
import { getNodeDecorators } from '../analysis/ast/decorators.ts'
import { isExpressionWrapper } from '../analysis/ast/nodes.ts'

/**
 * Recognizes a file tag at the start of any line, or a block that starts
 * with a legal notice tag and contains no other kinds of tags.
 *
 * @param value - The text of a JSDoc block without its outer comment delimiters.
 * @returns Whether the block matches a file or legal notice header.
 */
function isFileJsdoc(value: string): boolean {
  const content = value
    .slice(1)
    .replace(/^[\t ]*\* ?/gmu, '')
    .trim()

  return (
    /^@(?:file|fileoverview|overview)(?![\w-])/imu.test(content)
    || (/^@(?:license|copyright|preserve)(?![\w-])/iu.test(content)
      && !/^@(?!(?:license|copyright|preserve)(?![\w-]))[\w-]+/imu.test(
        content,
      ))
  )
}

/**
 * Gets the leading comments on a declaration, its export wrapper, decorators,
 * and any parenthesized or TypeScript wrappers around its expression.
 *
 * @param sourceCode - The current file's source code with comment access.
 * @param node - A declaration or an export containing a declaration.
 * @returns The associated leading comments in source order and the earliest
 *   relevant offset, including decorators and export wrappers. An export
 *   without a declaration has an empty comment list and its own start offset.
 *
 * @example
 * ```typescript
 * import { getDeclarationComments } from './jsdoc'
 *
 * // Inside an ExportNamedDeclaration visitor for a documented declaration.
 * const { comments } = getDeclarationComments(context.sourceCode, node)
 * comments[0]?.type // 'Block' when the first comment is JSDoc
 * ```
 */
export function getDeclarationComments(
  sourceCode: Pick<SourceCode, 'getCommentsBefore'>,
  node: ESTree.Node,
): { comments: Comment[]; start: number } {
  const anchors = new Set<ESTree.Node>()
  let declaration = node

  if (
    node.type === 'ExportNamedDeclaration'
    || node.type === 'ExportDefaultDeclaration'
  ) {
    if (!node.declaration) {
      return {
        comments: [],
        start: node.range[0],
      }
    }

    anchors.add(node)
    declaration = node.declaration
  }

  let parent = declaration.parent

  while (
    parent
    && isExpressionWrapper(parent)
    && parent.expression === declaration
  ) {
    declaration = parent
    parent = declaration.parent
  }

  if (
    (parent?.type === 'ExportNamedDeclaration'
      || parent?.type === 'ExportDefaultDeclaration')
    && parent.declaration === declaration
  ) {
    anchors.add(parent)
  }

  while (isExpressionWrapper(declaration)) {
    anchors.add(declaration)
    declaration = declaration.expression
  }

  anchors.add(declaration)

  for (const decorator of getNodeDecorators(declaration)) {
    anchors.add(decorator)
  }

  const comments = new Set<Comment>()
  let start = node.range[0]

  for (const anchor of anchors) {
    start = Math.min(start, anchor.range[0])

    for (const comment of sourceCode.getCommentsBefore(anchor)) {
      comments.add(comment)
    }
  }

  return {
    comments: Array.from(comments).toSorted(
      (left, right) => left.range[0] - right.range[0],
    ),
    start,
  }
}

/**
 * Finds the nearest leading JSDoc that documents a declaration. Export
 * wrappers and decorators can carry the comment. The lookup skips recognized
 * file or legal notice headers and trailing comments on the preceding statement.
 *
 * @param sourceCode - The current file's source code with token and comment access.
 * @param node - A declaration or an export containing a declaration.
 * @returns The declaration's JSDoc block, or `undefined` when absent.
 *
 * @example
 * ```typescript
 * import { getDeclarationJsdoc } from 'oxlint-plugin-kit'
 *
 * // Inside a FunctionDeclaration visitor, including exported functions.
 * const docs = getDeclarationJsdoc(context.sourceCode, node)
 * if (!docs) {
 *   context.report({ node, message: 'Document this function.' })
 * }
 * ```
 */
export function getDeclarationJsdoc(
  sourceCode: Pick<SourceCode, 'getCommentsBefore' | 'getTokenBefore'>,
  node: ESTree.Node,
): Comment | undefined {
  const { comments, start } = getDeclarationComments(sourceCode, node)

  return comments.findLast(comment => {
    if (
      comment.type !== 'Block'
      || !comment.value.startsWith('*')
      || isFileJsdoc(comment.value)
    ) {
      return false
    }

    const previous = sourceCode.getTokenBefore(comment)

    return (
      !previous
      || previous.range[0] >= start
      || previous.loc.end.line < comment.loc.start.line
    )
  })
}

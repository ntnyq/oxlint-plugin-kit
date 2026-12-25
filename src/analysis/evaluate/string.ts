import type { ESTree, SourceCode } from '@oxlint/plugins'
import { getStaticValue } from './static-value'

/** Returns a statically known string, without coercing other primitives. */
export function getStaticString(
  node: ESTree.Expression,
  sourceCode?: Pick<SourceCode, 'getScope'>,
): string | undefined {
  const value = getStaticValue(node, sourceCode)?.value

  return typeof value === 'string' ? value : undefined
}

import type {
  Definition,
  ESTree,
  Ranged,
  Reference,
  Scope,
  SourceCode,
  Variable,
} from '@oxlint/plugins'
import type { NodeOfType } from './ast/types'

/**
 * Indexes Oxlint's per-file scope references by identifier identity.
 */
const scopeReferences = new WeakMap<
  Scope,
  ReadonlyMap<NodeOfType<'Identifier'>, Reference>
>()

/**
 * Caches whether each binding has a write outside its initialization.
 */
const nonInitialWrites = new WeakMap<Variable, boolean>()

/**
 * Scans a binding's references at most once, regardless of declaration order.
 *
 * @param variable - The resolved binding to check for reassignment.
 * @returns Whether any reference writes to the binding outside initialization,
 *   even after the use being analyzed.
 */
function hasNonInitialWrite(variable: Variable): boolean {
  let written = nonInitialWrites.get(variable)

  if (written === undefined) {
    written = variable.references.some(
      candidate => candidate.isWrite() && !candidate.init,
    )
    nonInitialWrites.set(variable, written)
  }

  return written
}

/**
 * Gets the scope manager's reference for an identifier occurrence, when present.
 *
 * @param sourceCode - The current file's Oxlint source code with scope access.
 * @param identifier - The identifier occurrence to look up by node identity.
 * @returns The reference, including unresolved references, or `undefined`
 *   when the scope manager has no reference for the node.
 *
 * @example
 * ```typescript
 * import { findReference } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor.
 * const reference = findReference(context.sourceCode, node)
 * if (reference?.isWrite()) {
 *   context.report({ node, message: 'Unexpected write to this variable.' })
 * }
 * ```
 */
export function findReference(
  sourceCode: Pick<SourceCode, 'getScope'>,
  identifier: NodeOfType<'Identifier'>,
): Reference | undefined {
  for (
    let scope: Scope | null = sourceCode.getScope(identifier);
    scope;
    scope = scope.upper
  ) {
    let references = scopeReferences.get(scope)

    if (!references) {
      const index = new Map<NodeOfType<'Identifier'>, Reference>()

      for (const reference of scope.references) {
        if (!index.has(reference.identifier)) {
          index.set(reference.identifier, reference)
        }
      }

      scopeReferences.set(scope, index)
      references = index
    }

    const reference = references.get(identifier)

    if (reference) {
      return reference
    }
  }

  return undefined
}

/**
 * Narrow the scope manager's generic definition to a const declarator.
 *
 * @param definition - Binding definition at the reference site.
 * @returns Whether the binding belongs to a const declaration.
 *
 * @example
 * ```typescript
 * import { findReference, isConstDefinition } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor for limit in use(limit), after const limit = 3.
 * const definition = findReference(context.sourceCode, node)?.resolved?.defs[0]
 * if (isConstDefinition(definition)) {
 *   definition.node.init?.type // 'Literal'
 * }
 * ```
 */
export function isConstDefinition(
  definition: Definition | undefined,
): definition is Definition & {
  node: ESTree.VariableDeclarator
  parent: ESTree.VariableDeclaration & { kind: 'const' }
} {
  return (
    definition?.type === 'Variable'
    && definition.node.type === 'VariableDeclarator'
    && definition.parent?.type === 'VariableDeclaration'
    && definition.parent.kind === 'const'
  )
}

/**
 * Finds the initializer of an unambiguous const binding declared before the reference.
 *
 * @param variable - The binding resolved by the scope manager.
 * @param reference - The identifier use that must follow the declaration.
 * @returns The declarator, bound name, and initializer, or `undefined` if the
 *   binding is absent, ambiguous, lacks an earlier initializer, or is written
 *   outside its initialization.
 *
 * @example
 * ```typescript
 * import { findReference } from 'oxlint-plugin-kit'
 * import { getEarlierConstDefinition } from './scope'
 *
 * // Inside an Identifier visitor for the use in send(limit), after const limit = 3.
 * const variable = findReference(context.sourceCode, node)?.resolved
 * getEarlierConstDefinition(variable, node)?.init.type // 'Literal'
 * ```
 */
export function getEarlierConstDefinition(
  variable: Variable | null | undefined,
  reference: NodeOfType<'Identifier'>,
):
  | {
      declarator: ESTree.VariableDeclarator
      name: NodeOfType<'Identifier'>
      init: ESTree.Expression
    }
  | undefined {
  if (variable?.defs.length !== 1) {
    return undefined
  }

  const definition = variable.defs[0]

  if (
    !isConstDefinition(definition)
    || !definition.node.init
    || definition.node.range[1] > reference.range[0]
    || hasNonInitialWrite(variable)
  ) {
    return undefined
  }

  return {
    declarator: definition.node,
    name: definition.name,
    init: definition.node.init,
  }
}

/**
 * Looks up a name in the current lexical scope and its ancestors.
 *
 * @param scope - The innermost scope to search, or `null` when no scope is available.
 * @param name - The variable name to look up.
 * @returns The closest binding, or `undefined` when no scope declares the name.
 *
 * @example
 * ```typescript
 * import { findVariable } from 'oxlint-plugin-kit'
 *
 * // Inside an Identifier visitor.
 * const scope = context.sourceCode.getScope(node)
 * const definitions = findVariable(scope, node.name)?.defs ?? []
 * ```
 */
export function findVariable(
  scope: Scope | null,
  name: string,
): Variable | undefined {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set.get(name)

    if (variable) {
      return variable
    }
  }

  return undefined
}

/**
 * Requires the reference to run in the declaration's enclosing region.
 * Hoisted functions can be called before a later const is initialized.
 *
 * @param declarator - The const declarator whose initializer would be evaluated.
 * @param identifier - The reference to that binding.
 * @returns Whether the reference reaches the declaration region without crossing
 *   a function declaration or a `with` statement.
 */
export function isWithinInitializedRegion(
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
      parent.type === 'FunctionDeclaration'
      || parent.type === 'WithStatement'
    ) {
      return false
    }
  }

  return false
}

/**
 * Checks whether a reference occurs in syntax erased by TypeScript.
 *
 * @param node - The reference identifier, including JSX tag names.
 * @returns Whether an enclosing declaration or type excludes this read at runtime.
 */
function isTypeOnlyReference(node: ESTree.Node): boolean {
  let child = node

  while (child.parent) {
    const parent = child.parent

    // Legacy decorator calls receive the computed key even for erased fields.
    // Skip the field itself but keep checking for enclosing ambient declarations.
    if (
      (parent.type === 'PropertyDefinition'
        || parent.type === 'TSAbstractPropertyDefinition'
        || parent.type === 'TSAbstractAccessorProperty')
      && (child.type === 'Decorator'
        || (parent.computed
          && parent.key === child
          && parent.decorators.length > 0))
    ) {
      child = parent
      continue
    }

    if ('declare' in parent && parent.declare) {
      return true
    }

    switch (parent.type) {
      case 'TSTypeQuery':
      case 'TSTypeReference':
      case 'TSTypeLiteral':
      case 'TSInterfaceDeclaration':
      case 'TSClassImplements':
      case 'TSTypeAliasDeclaration':
      case 'TSTypeAnnotation':
      case 'TSAbstractMethodDefinition':
      case 'TSAbstractPropertyDefinition':
      case 'TSAbstractAccessorProperty':
      case 'TSDeclareFunction':
        return true
      case 'ExportNamedDeclaration':
      case 'ExportSpecifier':
        if (parent.exportKind === 'type') {
          return true
        }
    }

    child = parent
  }

  return false
}

/**
 * Resolves a runtime read, including JSX components recorded by Oxlint.
 *
 * @param reference - A reference from the file's scope manager.
 * @returns The binding for a runtime read, or undefined for other references.
 */
export function getRuntimeReadVariable(
  reference: Reference,
): Variable | undefined {
  const { identifier, resolved } = reference

  if (
    !reference.isRead()
    || !resolved?.defs.length
    || isTypeOnlyReference(identifier)
  ) {
    return undefined
  }

  return resolved
}

/**
 * Returns reads of outer bindings, including reads in nested closures.
 * Excludes predefined globals, unresolved names, and type-only references.
 *
 * @param node - The function whose captures to inspect.
 * @param sourceCode - Scope access for finding reads that cross the function boundary.
 * @returns One reference per captured read, or an empty array for a bodyless
 *   function or a function without captures.
 *
 * @example
 * ```typescript
 * import { getCapturedReferences } from 'oxlint-plugin-kit'
 *
 * // Inside an ArrowFunctionExpression visitor for n => n < limit, after const limit = 3.
 * const reads = getCapturedReferences(node, context.sourceCode)
 * reads.map(ref => ref.identifier.name) // ['limit']
 * ```
 */
export function getCapturedReferences(
  node: ESTree.Function | ESTree.ArrowFunctionExpression,
  sourceCode: Pick<SourceCode, 'getScope'>,
): readonly Reference[] {
  if (!node.body) {
    return []
  }

  return sourceCode.getScope(node).through.filter(reference => {
    const variable = getRuntimeReadVariable(reference)

    return variable !== undefined && variable.scope.block !== node
  })
}

/**
 * Indexes references once per file, including occurrences owned by outer scopes.
 */
const fileReferences = new WeakMap<ESTree.Program, Reference[]>()

/**
 * Gets references whose identifiers lie entirely inside a node or source range.
 *
 * @param sourceCode - The current file's AST and scope manager.
 * @param target - A ranged node or token, or a half-open pair of source offsets.
 * @returns References in source order, including nested scopes, writes and unresolved names.
 *   Empty or invalid ranges return an empty array.
 *
 * @example
 * ```typescript
 * import { getReferencesInRange } from 'oxlint-plugin-kit'
 *
 * // Inside an ObjectExpression visitor for { run: () => log(value) }.
 * getReferencesInRange(context.sourceCode, node).map(ref => ref.identifier.name)
 * // ['log', 'value']
 * ```
 */
export function getReferencesInRange(
  sourceCode: Pick<SourceCode, 'ast' | 'scopeManager'>,
  target: Ranged | readonly [number, number],
): readonly Reference[] {
  const [start, end] = 'range' in target ? target.range : target

  if (
    !Number.isInteger(start)
    || !Number.isInteger(end)
    || start < 0
    || start >= end
    || end > sourceCode.ast.range[1]
  ) {
    return []
  }

  let references = fileReferences.get(sourceCode.ast)

  if (!references) {
    references = sourceCode.scopeManager.scopes
      .flatMap(scope => scope.references)
      .toSorted((a, b) => a.identifier.range[0] - b.identifier.range[0])
    fileReferences.set(sourceCode.ast, references)
  }

  // Find the first possible match without rescanning earlier scopes on each query.
  let low = 0
  let high = references.length

  while (low < high) {
    const middle = Math.floor((low + high) / 2)

    if (references[middle]!.identifier.range[0] < start) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  const matches: Reference[] = []

  for (let index = low; index < references.length; index++) {
    const reference = references[index]!
    const range = reference.identifier.range

    if (range[0] >= end) {
      break
    }

    if (range[1] <= end) {
      matches.push(reference)
    }
  }

  return matches
}

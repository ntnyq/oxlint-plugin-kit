# oxlint-plugin-kit documentation

The rule authoring APIs and utilities are available from `oxlint-plugin-kit`. Vue script helpers are available from `oxlint-plugin-kit/vue` and the Vitest adapter from `oxlint-plugin-kit/vitest-tester`.

| Guide                                           | APIs                                                                                                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Writing rules](./rules.md)                     | `defineTypedRule`, `defineTypedRuleFromSchema`, rule options, context, diagnostics, and inferred types                                                |
| [AST and expressions](./ast.md)                 | `isNodeOfType`, `findAncestor`, `unwrapExpression`, `getStaticPropertyName`, `getStaticValue`, `hasSideEffect`                                        |
| [Scopes and imports](./scope.md)                | `findVariable`, `findReference`, `getImportBinding`, `getImportReferences`, `getImportedCallee`, `getImportedCalleePath`, `getImportedExpressionPath` |
| [Source code](./source-code.md)                 | `isPunctuator`, `isComment`, `getFunctionHeadLocation`, `getParenthesizedRange`, `getLintDirectives`, `getDeclarationJsdoc`                           |
| [Fixes](./fixes.md)                             | `removeSeparatedItem`, `removeCommaSeparatedItem`, `removeImportSpecifier`                                                                            |
| [Vue scripts](./vue.md)                         | Vue API calls, compiler macros, props, emits, models, and component options                                                                           |
| [Testing rules with Vitest](./vitest-tester.md) | `run`, `runClassic`, `TestCases`, `RunOptions`                                                                                                        |

---
name: ebuilder-vscode-feature
description: Implement or review eBuilder YAML VS Code extension changes to activation, language registration, syntax highlighting, bracket pairs, schema status or root style LESS completions. Use for editor behavior, not server formatting or schema definitions.
---

# Change the editor experience

Read [AGENTS.md](../../../AGENTS.md). For a plan or review, stop before editing. For implementation, use a feature branch. Do not start an upstream sync or refresh the server for an editor-only change.

## Reproduce and route

Record a minimal YAML example, filename, language ID, cursor, action and expected result. Include ordinary YAML as a control. For unfamiliar app syntax, consult `macros-reply-ebuilder-next-v4` and `macros-reply-ebuilder-skill` read-only when available and authorized, or request an example.

Route schema definitions, JavaScript language intelligence and formatting to the server's `ebuilder-server-feature` skill. For a paired change, define the client/server contract first and use [server parity](../ebuilder-server-parity/SKILL.md) before consuming the accepted server change.

## Follow the relevant editor path

- **Activation and status:** compare `package.json` activation events, extensions, aliases and `eBuilder.yaml` registration with `src/extension.ts` selectors and `src/schema-status-bar-item.ts`. Check both an eBuilder workspace and a regular YAML document. Preserve existing client IDs and schema-provider precedence unless the request changes them.
- **Highlighting and typing:** keep `source.eBuilder.yaml` and embedded scope mappings aligned with `syntaxes/yaml.tmLanguage.json`. Check `${{ ... }}` inline and block JavaScript, `style: |` LESS, and where each scope ends. Inspect `language-configuration.json` for `${...}` and `${{...}}` bracket, auto-close and surround pairs. Test a neighboring YAML key for scope leakage.
- **Root style completion:** trace `provideCompletionItem` in `src/extension.ts` through `isInRootComponentStyle` and `buildRootStyleVirtualContent` in `src/eBuilderYaml.ts`. Check the cached YAML document, selected document in a stream, root string property, line padding and cursor offsets. Preserve the encoded URI round trip through `embedded-content://less/` and `vscode.executeCompletionItemProvider`. Nested `style` and unrelated keys must use `next`. Keep highlighting separate from completion forwarding.

## Verify

Add a focused case to the relevant existing suite, such as `test/completion.test.ts` with `test/helper.ts` or `test/json-schema-selection.test.ts`. Check the expected item or range, not just that a list exists. For grammar-only changes inspect token scopes in an Extension Development Host if available.

Read `package.json` before running scripts. Use `npm run compile` and `npm test` for affected client behavior. For activation or bundle changes run `npm run build` and the applicable `npm run smoke-test` / `npm run smoke-test-web`. Report which host and server were used, results and skipped checks. Do not commit `dist/`, `out/` or VSIX artifacts.

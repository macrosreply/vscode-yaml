---
name: ebuilder-server-parity
description: Compare the eBuilder VS Code extension with the accepted yaml-language-server fork. Use when reviewing or updating the locked Git dependency, reconciling copied src/languageservice modules, or verifying desktop and web server bundles.
---

# Review the two server inputs independently

Read [AGENTS.md](../../../AGENTS.md). Default to a report, not an update. Locate `yaml-language-server` by its `redhat-developer/yaml-language-server` origin and `macrosreply/yaml-language-server` fork. If missing, report what can be verified locally and stop before cross-repo changes. Do not fetch or edit for a read-only comparison.

## 1. Installed server

From the extension root, inspect the requested dependency and the resolved commit:

```sh
node -p "require('./package.json').dependencies['yaml-language-server']"
node -p "require('./package-lock.json').packages['node_modules/yaml-language-server'].resolved"
```

Compare the resolved Git SHA with `git ls-remote --heads forked ebuilder-yaml` **in the server repo**. Verify any proposed target is an accepted commit on that branch and contains the intended changes. For a pending server PR, report the candidate separately; do not lock a temporary branch. When objects are available, inspect `git diff --stat <locked-sha> <accepted-sha>` in the server. If they are not, mark the gap rather than guessing from package versions.

Report `manifest source | locked SHA | accepted SHA | relevant changes | action`. Only for an approved refresh on an extension topic branch:

1. Preserve `github:macrosreply/yaml-language-server#ebuilder-yaml` in `package.json`. Use the repo's npm version and a targeted `npm update yaml-language-server --package-lock-only` rather than hand-editing `resolved`. Do not install upstream `next`.
2. Re-read the lock entry and inspect the diff. Stop on an unexpected SHA, moving target or unrelated dependency churn. Do not claim the refresh succeeded just because npm exited successfully.
3. Validate a clean install from the lockfile in a suitable build checkout. Check that the Git dependency's build produced the actual inputs named in `webpack.config.js`. A matching semver alone proves nothing about a Git build.

## 2. Copied language-service modules

`src/eBuilderYaml.ts` imports `yamlDocumentsCache` and `matchOffsetToDocument` from the extension's own `src/languageservice/`. Updating the installed dependency does not touch these files.

1. In the extension, enumerate `git ls-tree -r <extension-ref> -- src/languageservice/`. Include pending worktree changes separately. Compare relative paths and blob IDs with `git ls-tree -r <server-ref> -- src/languageservice/` in the server. Use the extension's paths as the review set; server-only files are not automatically missing copies.
2. For each difference, compare the prior server source, current extension adaptation and incoming server source. Use file history to establish the last copy point; the old lock SHA is **not** necessarily that point. If unknown, label it unknown. Inspect renames/deletions and changed transitive imports. Use `git show <ref>:<path>` per repo, or `git diff --no-index` between verified worktree files (exit 1 means differences).
3. Distinguish formatting from behavioral or compiler changes. In particular check `parser/yaml-documents.ts` for `declare root`, `utils/charCode.ts` for lint handling, and parser/cache, validator and offset utilities for API changes. Check the extension's TypeScript target and browser compatibility before porting imports.
4. Report identical, different and missing counts, then `path | prior difference | incoming change | keep/port/defer | reason | check`. Only port reviewed changes required by the client, preserving local adaptations and license headers. Never bulk-copy, delete missing paths automatically or reformat the tree.

## 3. Verify the actual consumer

- **Sibling debug:** `src/node/yamlClientMain.ts` uses the sibling build when `DEBUG_VSCODE_YAML=true`. Confirm its expected path and build the server first. Label this a source check only.
- **Bundled desktop:** with the debug override unset, check the installed server's webpack entry and `dist/languageserver.js`. Run `npm run build`, `npm test` and `npm run smoke-test` as applicable. Verify the changed server feature and root LESS suggestions, including an ordinary YAML control.
- **Web:** inspect `src/webworker/yamlClientMain.ts`, the worker entry and formatter alias in `webpack.config.js`. Run `npm run smoke-test-web` against built assets. The current `build/polyfills/yamlFormatter.js` returns no edits; web success is not a desktop formatter test.

Report each environment and result separately, including skipped checks. Do not rely on a CI job that substitutes `yaml-language-server@next` as evidence for the fork.

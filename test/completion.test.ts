/* --------------------------------------------------------------------------------------------
 * Copyright (c) Red Hat, Inc. All rights reserved.
 * Licensed under the MIT License. See License.txt in the project root for license information.
 * ------------------------------------------------------------------------------------------ */

import * as vscode from 'vscode';
import * as assert from 'assert';
import { getDocUri, activate, testCompletion, updateSettings, testCompletionNotEmpty, resetSettings } from './helper';
import * as path from 'path';

describe('Completion should work in multiple different scenarios', () => {
  const docUri = getDocUri(path.join('completion', 'completion.yaml'));
  const travisUri = getDocUri(path.join('completion', '.travis.yml'));

  afterEach(async () => {
    await resetSettings('schemas', {});
    await resetSettings('schemaStore.enable', true);
  });

  after(async () => {
    vscode.window.tabGroups.close(vscode.window.tabGroups.activeTabGroup);
  });

  it('forwards LESS completion only for a root eBuilder style block', async () => {
    await activate(docUri);
    const document = await vscode.workspace.openTextDocument({
      language: 'eBuilder.yaml',
      content: 'style: |\n  .card {\n    col\n  }\nchild:\n  style: |\n    .card {\n      col\n    }\n',
    });

    for (const [line, expected] of [
      [2, true],
      [7, false],
    ] as const) {
      const result = await vscode.commands.executeCommand<vscode.CompletionList>(
        'vscode.executeCompletionItemProvider',
        document.uri,
        document.lineAt(line).range.end
      );
      const hasColor = result.items.some(({ label }) => (typeof label === 'string' ? label : label.label) === 'color');
      assert.strictEqual(hasColor, expected, `Unexpected LESS completion on line ${line}`);
    }
  });

  it('completion works with local schema', async () => {
    await activate(docUri);
    const schemaPath = path.join(__dirname, '..', '..', 'test', 'testFixture', 'schemas', 'basic_completion_schema.json');
    await updateSettings('schemas', {
      [vscode.Uri.file(schemaPath).toString()]: 'completion.yaml',
    });
    await testCompletion(docUri, new vscode.Position(0, 0), {
      items: [
        { label: '#region', kind: vscode.CompletionItemKind.Snippet },
        {
          label: 'my_key',
          kind: 9,
        },
      ],
    });
  });

  it('completion works with external schema', async () => {
    await activate(docUri);
    await updateSettings('schemas', {
      'https://gist.githubusercontent.com/JPinkney/4c4a43977932402c2a09a677f29287c3/raw/4d4f638b37ddeda84fb27e6b2cf14d3dc0793029/a.yaml':
        'completion.yaml',
    });
    await testCompletion(docUri, new vscode.Position(0, 0), {
      items: [
        { label: '#region', kind: vscode.CompletionItemKind.Snippet },
        {
          label: 'version',
          kind: 9,
        },
      ],
    });
  });

  it('completion works with schema store schema', async () => {
    await activate(travisUri);
    await updateSettings('schemaStore.enable', true);
    await testCompletionNotEmpty(travisUri, new vscode.Position(0, 0));
  });

  it('completion does not work with schema store disabled and no schemas set', async () => {
    await activate(travisUri);
    await updateSettings('schemaStore.enable', false);
    await testCompletion(travisUri, new vscode.Position(0, 0), {
      items: [
        { label: '#region', kind: vscode.CompletionItemKind.Snippet },
        {
          label: 'Inline schema',
          kind: 0,
        },
      ],
    });
  });
});

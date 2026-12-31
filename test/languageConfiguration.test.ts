/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Red Hat, Inc. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { sleep } from './helper';

describe('Language configuration', () => {
  for (const [content, column, expected] of [
    ['key: "hello"', 7, 'hello'],
    ["key: 'hello'", 7, 'hello'],
    ['app.name: hello-world', 2, 'app.name'],
    ['app.name: hello-world', 15, 'hello-world'],
    ['url: https://example.com/path', 14, 'https://example.com/path'],
    ['base: &my-anchor', 10, '&my-anchor'],
    ['alias: *my-anchor', 11, '*my-anchor'],
    ['key: |\n  multiline', 2, 'key'],
    ["key: don't", 6, "don't"],
    ['list: [first, second]', 9, 'first'],
    ['unicode: café', 11, 'café'],
    ['time: 12:30', 8, '12:30'],
    ['path: /usr/local/bin', 10, '/usr/local/bin'],
    ['key: "hello world"', 13, 'world'],
    ["key: 'it''s'", 7, 'it'],
    ['map: {name: "alice"}', 15, 'alice'],
    ['list: ["first", "second"]', 18, 'second'],
    ['pair: value#suffix', 9, 'value#suffix'],
    ['key: "café"', 8, 'café'],
    ['key: ""', 6, undefined],
    ['list: []', 7, undefined],
  ] as const) {
    it(`selects ${expected} without YAML delimiters in ${content}`, async () => {
      const doc = await vscode.workspace.openTextDocument({ language: 'yaml', content });
      await vscode.window.showTextDocument(doc);
      const word = doc.getWordRangeAtPosition(new vscode.Position(0, column));
      if (expected === undefined) {
        assert.strictEqual(word, undefined);
      } else {
        assert.ok(word);
        assert.strictEqual(doc.getText(word), expected);
      }
    });
  }

  it('expands selection to the word before the quoted scalar', async () => {
    const doc = await vscode.workspace.openTextDocument({ language: 'yaml', content: 'key: "hello"' });
    const editor = await vscode.window.showTextDocument(doc);
    const position = new vscode.Position(0, 7);
    editor.selection = new vscode.Selection(position, position);
    await vscode.commands.executeCommand('editor.action.smartSelect.expand');
    assert.strictEqual(doc.getText(editor.selection), 'hello');
    await vscode.commands.executeCommand('editor.action.smartSelect.expand');
    assert.ok(editor.selection.contains(new vscode.Range(0, 5, 0, 10)));
    assert.notStrictEqual(doc.getText(editor.selection), 'hello');
  });

  it('increases indentation after a key or list item with an anchor', () => {
    const configPath = path.resolve(__dirname, '..', '..', 'language-configuration.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const increaseIndentPattern = new RegExp(config.indentationRules.increaseIndentPattern);
    assert.ok(increaseIndentPattern.test('base: &base'));
    assert.ok(increaseIndentPattern.test('- &item'));
    assert.ok(increaseIndentPattern.test('second: &ref-erance'));
    assert.ok(increaseIndentPattern.test('- &item.v2'));
    assert.ok(!increaseIndentPattern.test('key: value'));
    assert.ok(!increaseIndentPattern.test('- item'));
  });

  for (const language of ['eBuilder.yaml', 'yaml']) {
    it(`formats ${language} by default`, async () => {
      const doc = await vscode.workspace.openTextDocument({ language, content: 'values: [one,two]\n' });
      assert.strictEqual(vscode.workspace.getConfiguration('yaml', doc).inspect('format.enable')?.defaultValue, true);

      const deadline = Date.now() + 5000;
      let edits: vscode.TextEdit[] | undefined;
      do {
        edits = await vscode.commands.executeCommand<vscode.TextEdit[]>('vscode.executeFormatDocumentProvider', doc.uri, {
          tabSize: 2,
          insertSpaces: true,
        });
        if (edits?.length) {
          break;
        }
        await sleep(100);
      } while (Date.now() < deadline);

      assert.ok(edits?.length, `No formatting edits were returned for ${language}`);
      const edit = new vscode.WorkspaceEdit();
      edit.set(doc.uri, edits);
      assert.ok(await vscode.workspace.applyEdit(edit));
      assert.strictEqual(doc.getText(), 'values: [one, two]\n');
    });
  }
});

describe('SQL placeholder highlighting', () => {
  const content = [
    'command: |',
    '  WHERE id = ${item_id} AND name = ${items[0].name|String}',
    'check: "${display name}"',
    'fallback: ${missing_id ?? 0}',
    'escaped: \\${escaped_id}',
    'macro: ${$EB_ENV(EB_NAME)}',
    'expression: ${{ data.id }}',
    'incomplete: ${item_id',
    'other: ${EB_NAME:-fallback}',
  ].join('\n');

  async function getTokens(file: string, language = 'eBuilder.yaml'): Promise<string[]> {
    const uri = vscode.Uri.parse(`untitled:/app/${file}`);
    const doc = await vscode.languages.setTextDocumentLanguage(await vscode.workspace.openTextDocument(uri), language);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, new vscode.Range(new vscode.Position(0, 0), doc.positionAt(doc.getText().length)), content);
    assert.ok(await vscode.workspace.applyEdit(edit));

    const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', doc.uri);
    const result: string[] = [];
    let line = 0;
    let column = 0;
    const data = tokens?.data ?? [];
    for (let i = 0; i < data.length; i += 5) {
      line += data[i];
      column = data[i + 1] + (data[i] === 0 ? column : 0);
      result.push(doc.getText(new vscode.Range(line, column, line, column + data[i + 2])));
    }
    return result;
  }

  it('highlights complete variables in SQL config scalars', async () => {
    const expected = ['${item_id}', '${items[0].name|String}', '${display name}', '${missing_id ?? 0}', '${escaped_id}'];
    assert.deepStrictEqual(await getTokens('configs/sql.orders.yaml'), expected);
    assert.deepStrictEqual(await getTokens('configs/sql.yml'), expected);
  });

  it('does not highlight placeholders outside eBuilder SQL config files', async () => {
    assert.deepStrictEqual(await getTokens('components/sql.orders.yaml'), []);
    assert.deepStrictEqual(await getTokens('configs/sqlx.yaml'), []);
    assert.deepStrictEqual(await getTokens('configs/sql.standard.yaml', 'yaml'), []);
  });
});

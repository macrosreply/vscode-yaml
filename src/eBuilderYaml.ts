import type { TextDocument } from 'vscode-languageserver-textdocument';
import type { TelemetryService } from './extension';
import { yamlDocumentsCache } from './languageservice/parser/yaml-documents';
import { matchOffsetToDocument } from './languageservice/utils/arrUtils';

export const SQL_YAML_LANGUAGE_ID = 'ebuilder-sql-yaml';

export const isInRootComponentStyle = (document: TextDocument, offset: number, telemetry: TelemetryService): boolean => {
  try {
    const doc = yamlDocumentsCache.getYamlDocument(document);
    const currentDoc = matchOffsetToDocument(offset, doc);
    const node = currentDoc?.getNodeFromOffset(offset);

    return (
      node?.type === 'string' &&
      node.parent?.type === 'property' &&
      node.parent.valueNode === node &&
      node.parent.keyNode.value === 'style' &&
      node.parent.parent?.parent == null
    );
  } catch (error) {
    telemetry.send({
      name: 'eBuilderYaml.isInRootComponentStyle',
      properties: {
        error,
      },
    });

    return false;
  }
};

export const buildRootStyleVirtualContent = (document: TextDocument, offset: number, telemetry: TelemetryService): string => {
  try {
    const doc = yamlDocumentsCache.getYamlDocument(document);
    const currentDoc = matchOffsetToDocument(offset, doc);
    const node = currentDoc.getNodeFromOffset(offset, true);
    // we need to + 1 here, since the offset of `node` is offset of `|` character
    const startPositionLine = document.positionAt(node.offset).line + 1;
    const endPositionLine = document.positionAt(node.offset + node.length - 1).line;
    return document
      .getText()
      .split('\n')
      .map((line, i) => {
        if (i >= startPositionLine && i <= endPositionLine) {
          return line;
        }

        return ' '.repeat(line.length);
      })
      .join('\n');
  } catch (error) {
    telemetry.send({
      name: 'eBuilderYaml.buildRootStyleVirtualContent',
      properties: {
        error,
      },
    });

    return document.getText();
  }
};

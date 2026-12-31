/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Red Hat, Inc. All rights reserved.
 *  Copyright (c) Adam Voss. All rights reserved.
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/
'use strict';

import type { CompletionList, ExtensionContext } from 'vscode';
import { workspace, extensions, window, commands, Uri, languages, SemanticTokensBuilder, SemanticTokensLegend } from 'vscode';
import type {
  BaseLanguageClient,
  DocumentFormattingRegistrationOptions,
  LanguageClientOptions,
  ResponseError,
} from 'vscode-languageclient';
import {
  CancellationToken,
  DidChangeConfigurationNotification,
  DocumentFormattingRequest,
  NotificationType,
  RequestType,
  RevealOutputChannelOn,
} from 'vscode-languageclient';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { CUSTOM_SCHEMA_REQUEST, CUSTOM_CONTENT_REQUEST, SchemaExtensionAPI } from './schema-extension-api';
import { joinPath } from './paths';
import type { IJSONSchemaCache } from './json-schema-content-provider';
import { getJsonSchemaContent, JSONSchemaDocumentContentProvider } from './json-schema-content-provider';
import { getConflictingExtensions, showUninstallConflictsNotification } from './extensionConflicts';
import { TelemetryErrorHandler, TelemetryOutputChannel } from './telemetry';
import { createJSONSchemaStatusBarItem } from './schema-status-bar-item';
import { initializeRecommendation } from './recommendation';
import { buildRootStyleVirtualContent, isInRootComponentStyle, SQL_YAML_LANGUAGE_ID } from './eBuilderYaml';
import { applyAutoDisableSchemaDetection } from './autoDisableSchemaDetection';

export interface ISchemaAssociations {
  [pattern: string]: string[];
}

export interface ISchemaAssociation {
  fileMatch: string[];
  uri: string;
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace SettingIds {
  export const maxItemsComputed = 'yaml.maxItemsComputed';
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace StorageIds {
  export const maxItemsExceededInformation = 'yaml.maxItemsExceededInformation';
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace SchemaAssociationNotification {
  export const type: NotificationType<ISchemaAssociations | ISchemaAssociation[]> = new NotificationType(
    'json/schemaAssociations'
  );
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace VSCodeContentRequestRegistration {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  export const type: NotificationType<{}> = new NotificationType('yaml/registerContentRequest');
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace VSCodeContentRequest {
  export const type: RequestType<string, string, ResponseError<undefined>> = new RequestType('vscode/content');
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace FSReadFile {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  export const type: RequestType<string, string, {}> = new RequestType('fs/readFile');
}

export const FSReadUriType: RequestType<string, string, unknown> = new RequestType('fs/readUri');

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace DynamicCustomSchemaRequestRegistration {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  export const type: NotificationType<{}> = new NotificationType('yaml/registerCustomSchemaRequest');
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace ResultLimitReachedNotification {
  export const type: NotificationType<string> = new NotificationType('yaml/resultLimitReached');
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace SchemaSelectionRequests {
  export const type: NotificationType<void> = new NotificationType('yaml/supportSchemaSelection');
  export const schemaStoreInitialized: NotificationType<void> = new NotificationType('yaml/schema/store/initialized');
}

let client: BaseLanguageClient;

const lsName = 'YAML Support';

export type LanguageClientConstructor = (
  name: string,
  description: string,
  clientOptions: LanguageClientOptions
) => BaseLanguageClient;

export interface RuntimeEnvironment {
  readonly telemetry: TelemetryService;
  readonly schemaCache: IJSONSchemaCache;
}

export interface TelemetryService {
  send(arg: { name: string; properties?: unknown }): Promise<void>;
  sendStartupEvent(): Promise<void>;
}

export async function startClient(
  context: ExtensionContext,
  newLanguageClient: LanguageClientConstructor,
  runtime: RuntimeEnvironment
): Promise<SchemaExtensionAPI> {
  const virtualDocumentContents = new Map<string, string>();
  const telemetryErrorHandler = new TelemetryErrorHandler(runtime.telemetry, lsName, 4);
  const outputChannel = window.createOutputChannel(lsName, { log: true });
  const l10nPath = context.asAbsolutePath('./dist/l10n');
  // Options to control the language client
  const clientOptions: LanguageClientOptions = {
    // Register the server for on disk and newly created YAML documents
    documentSelector: [
      { language: 'yaml' },
      { language: 'eBuilder.yaml' },
      { language: SQL_YAML_LANGUAGE_ID },
      { language: 'yaml-textmate' },
      { language: 'yaml-tmlanguage' },
      { language: 'ansible' },
      { language: 'azure-pipelines' },
      { language: 'dockercompose' },
      { language: 'github-actions-workflow' },
      { language: 'home-assistant' },
      { language: 'manifest-yaml' },
      { language: 'spring-boot-properties-yaml' },
    ],
    synchronize: {
      // Notify the server about file changes to YAML and JSON files contained in the workspace
      fileEvents: [workspace.createFileSystemWatcher('{**/*.json,**/*.yaml,**/*.eyaml,**/*.yml}')],
    },
    revealOutputChannelOn: RevealOutputChannelOn.Never,
    errorHandler: telemetryErrorHandler,
    outputChannel: new TelemetryOutputChannel(outputChannel, runtime.telemetry),
    initializationOptions: {
      l10nPath,
    },
    middleware: {
      handleRegisterCapability: async (params, next) => {
        // The server explicitly registers its formatter for YAML language IDs.
        for (const registration of params.registrations) {
          if (registration.method === DocumentFormattingRequest.method) {
            const options: DocumentFormattingRegistrationOptions | undefined = registration.registerOptions;
            options?.documentSelector?.push({ language: SQL_YAML_LANGUAGE_ID });
          }
        }
        await next(params, CancellationToken.None);
      },
      workspace: {
        configuration: applyAutoDisableSchemaDetection,
      },
      provideCompletionItem: async (document, position, context, token, next) => {
        if (document.languageId !== 'eBuilder.yaml' && document.languageId !== SQL_YAML_LANGUAGE_ID) {
          return next(document, position, context, token);
        }
        const originalUri = document.uri.toString(true);
        const yamlDocument = TextDocument.create(originalUri, document.languageId, document.version, document.getText());
        const offset = document.offsetAt(position);
        if (!isInRootComponentStyle(yamlDocument, offset, runtime.telemetry)) {
          return next(document, position, context, token);
        }

        // The first virtual document can trigger LESS activation after completion has already run.
        await extensions.getExtension('vscode.css-language-features')?.activate();
        virtualDocumentContents.set(originalUri, buildRootStyleVirtualContent(yamlDocument, offset, runtime.telemetry));
        const vdocUri = Uri.from({
          scheme: 'embedded-content',
          authority: 'less',
          path: `/${encodeURIComponent(originalUri)}.less`,
          query: String(yamlDocument.version),
        });
        return commands.executeCommand<CompletionList>(
          'vscode.executeCompletionItemProvider',
          vdocUri,
          position,
          context.triggerCharacter
        );
      },
    },
  };

  // Create the language client and start it
  client = newLanguageClient('eBuilder.yaml', lsName, clientOptions);

  const schemaExtensionAPI = new SchemaExtensionAPI(client);

  const sqlVariableLegend = new SemanticTokensLegend(['variable']);
  const sqlConfigPattern = '**/configs/{sql,sql.*}.{yml,yaml}';
  context.subscriptions.push(
    languages.registerDocumentSemanticTokensProvider(
      ['eBuilder.yaml', SQL_YAML_LANGUAGE_ID].map((language) => ({ language, pattern: sqlConfigPattern })),
      {
        provideDocumentSemanticTokens(document, token) {
          const builder = new SemanticTokensBuilder(sqlVariableLegend);
          for (const match of document
            .getText()
            .matchAll(/\$\{[ \t]*[\p{L}\p{N}_.[\]-]+(?:[ \t]+[\p{L}\p{N}_.[\]-]+)*(?:\|\w+)*[ \t]*(?:\?\?[^{}\r\n]*)?\}/gu)) {
            if (token.isCancellationRequested) {
              return;
            }
            const start = document.positionAt(match.index);
            builder.push(start.line, start.character, match[0].length, 0);
          }
          return builder.build();
        },
      },
      sqlVariableLegend
    )
  );
  context.subscriptions.push(
    workspace.registerTextDocumentContentProvider(
      'json-schema',
      new JSONSchemaDocumentContentProvider(runtime.schemaCache, schemaExtensionAPI)
    )
  );
  context.subscriptions.push(
    workspace.registerTextDocumentContentProvider('embedded-content', {
      provideTextDocumentContent: (uri) => {
        // Remove leading `/` and ending `.less` to get original URI
        const originalUri = uri.path.slice(1).slice(0, -5);
        const decodedUri = decodeURIComponent(originalUri);

        return virtualDocumentContents.get(decodedUri);
      },
    })
  );
  context.subscriptions.push(
    workspace.onDidCloseTextDocument((document) => virtualDocumentContents.delete(document.uri.toString(true)))
  );

  context.subscriptions.push(
    client.onTelemetry((e) => {
      runtime.telemetry.send(e);
    })
  );

  findConflicts();
  // If the server asks for custom schema content, get it and send it back
  client.onRequest(CUSTOM_SCHEMA_REQUEST, (resource: string) => {
    return schemaExtensionAPI.requestCustomSchema(resource);
  });
  client.onRequest(CUSTOM_CONTENT_REQUEST, (uri: string) => {
    return schemaExtensionAPI.requestCustomSchemaContent(uri);
  });
  client.onRequest(VSCodeContentRequest.type, (uri: string) => {
    return getJsonSchemaContent(uri, runtime.schemaCache);
  });
  client.onRequest(FSReadFile.type, async (fsPath: string) => {
    try {
      const uint8array = await workspace.fs.readFile(Uri.file(fsPath));
      return new TextDecoder().decode(uint8array);
    } catch {
      const workspaceFolderBasedPath = workspace.workspaceFolders[0].uri.with({ path: fsPath });
      const uint8array = await workspace.fs.readFile(workspaceFolderBasedPath);
      return new TextDecoder().decode(uint8array);
    }
  });
  client.onRequest(FSReadUriType, async (uri: string) => {
    try {
      const parsedUri = Uri.parse(uri);
      const uint8array = await workspace.fs.readFile(parsedUri);
      return new TextDecoder().decode(uint8array);
    } catch (e) {
      window.showErrorMessage(`Error while retrieving content of '${uri}': ${e}`);
    }
  });

  // Adapted from:
  // https://github.com/microsoft/vscode/blob/94c9ea46838a9a619aeafb7e8afd1170c967bb55/extensions/json-language-features/client/src/jsonClient.ts#L305-L318
  client.onNotification(ResultLimitReachedNotification.type, async (message) => {
    const shouldPrompt = context.globalState.get<boolean>(StorageIds.maxItemsExceededInformation) !== false;
    if (shouldPrompt) {
      const ok = 'Ok';
      const openSettings = 'Open Settings';
      const neverAgain = "Don't Show Again";
      const pick = await window.showInformationMessage(
        `${message}\nUse setting '${SettingIds.maxItemsComputed}' to configure the limit.`,
        ok,
        openSettings,
        neverAgain
      );
      if (pick === neverAgain) {
        await context.globalState.update(StorageIds.maxItemsExceededInformation, false);
      } else if (pick === openSettings) {
        await commands.executeCommand('workbench.action.openSettings', SettingIds.maxItemsComputed);
      }
    }
  });

  client.onNotification(SchemaSelectionRequests.schemaStoreInitialized, () => {
    createJSONSchemaStatusBarItem(context, client);
  });

  try {
    await client.start();

    // Send a notification to the server with any YAML schema associations in all extensions
    client.sendNotification(SchemaAssociationNotification.type, getSchemaAssociations());

    // If the extensions change, fire this notification again to pick up on any association changes
    context.subscriptions.push(
      extensions.onDidChange(async () => {
        client.sendNotification(DidChangeConfigurationNotification.type, { settings: null });
        client.sendNotification(SchemaAssociationNotification.type, getSchemaAssociations());
        findConflicts();
      })
    );
    // Tell the server that the client is ready to provide custom schema content
    client.sendNotification(DynamicCustomSchemaRequestRegistration.type);
    // Tell the server that the client supports schema requests sent directly to it
    client.sendNotification(VSCodeContentRequestRegistration.type);
    // Tell the server that the client supports schema selection requests
    client.sendNotification(SchemaSelectionRequests.type);

    sendStartupTelemetryEvent(runtime.telemetry, true);

    initializeRecommendation(context);
  } catch (err) {
    sendStartupTelemetryEvent(runtime.telemetry, false, err);
  }

  return schemaExtensionAPI;
}

export function deactivate(): Thenable<void> | undefined {
  if (!client) {
    return undefined;
  }
  return client.stop();
}

/**
 * Finds extensions that conflict with VSCode-YAML.
 * If one or more conflicts are found then show an uninstall notification
 * If no conflicts are found then do nothing
 */
function findConflicts(): void {
  const conflictingExtensions = getConflictingExtensions();
  if (conflictingExtensions.length > 0) {
    showUninstallConflictsNotification(conflictingExtensions);
  }
}

function getSchemaAssociations(): ISchemaAssociation[] {
  const associations: ISchemaAssociation[] = [];
  extensions.all.forEach((extension) => {
    const packageJSON = extension.packageJSON;
    if (packageJSON && packageJSON.contributes && packageJSON.contributes.yamlValidation) {
      const yamlValidation = packageJSON.contributes.yamlValidation;
      if (Array.isArray(yamlValidation)) {
        yamlValidation.forEach((jv) => {
          // eslint-disable-next-line prefer-const
          let { fileMatch, url } = jv;
          if (typeof fileMatch === 'string') {
            fileMatch = [fileMatch];
          }
          if (Array.isArray(fileMatch) && typeof url === 'string') {
            let uri: string = url;
            if (uri[0] === '.' && uri[1] === '/') {
              uri = joinPath(extension.extensionUri, uri).toString();
            }
            fileMatch = fileMatch.map((fm) => {
              if (fm[0] === '%') {
                fm = fm.replace(/%APP_SETTINGS_HOME%/, '/User');
                fm = fm.replace(/%MACHINE_SETTINGS_HOME%/, '/Machine');
                fm = fm.replace(/%APP_WORKSPACES_HOME%/, '/Workspaces');
              } else if (!fm.match(/^(\w+:\/\/|\/|!)/)) {
                fm = '/' + fm;
              }
              return fm;
            });
            associations.push({ fileMatch, uri });
          }
        });
      }
    }
  });
  return associations;
}

async function sendStartupTelemetryEvent(telemetry: TelemetryService, initialized: boolean, err?: Error): Promise<void> {
  const startUpEvent = {
    name: 'startup',
    properties: {
      'yaml.server.initialized': initialized,
    },
  };
  if (err?.message) {
    startUpEvent.properties['error'] = err.message;
  }
  await telemetry.send(startUpEvent);
}

export function logToExtensionOutputChannel(message: string): void {
  client.outputChannel.appendLine(message);
}

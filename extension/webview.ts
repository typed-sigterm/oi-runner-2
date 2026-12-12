import type { Eventa } from '@moeru/eventa';
import type { OJ, RunLaunchMessage } from '../shared/events';
import type { WebviewEventContext } from '../shared/webview-transport';
import { defineInvokeHandlers } from '@moeru/eventa';
import { getWebviewHtml } from 'virtual:vscode';
import * as vscode from 'vscode';
import { version } from '../package.json';
import { events, OJNames, requests } from '../shared/events';
import { createWebviewContext } from '../shared/webview-transport';
import { getAutoSave, getConfiguredDefaultTask, getConfiguredTasks, getDefaultTask, isConfigured } from './config';
import { OJ_INSTANCE } from './oj';
import { Runner } from './runner';
import { logger } from './utils';

class PanelProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly VIEW_TYPE = 'oi-runner-2.panel';

  constructor(private _extensionContext: vscode.ExtensionContext) {
    this.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(this._handleActiveEditorChange, this),
      vscode.workspace.onDidChangeTextDocument(this._handleDocumentChange, this),
      vscode.workspace.onDidRenameFiles(this._handleFilesRename, this),
    );
  }

  public dispose() {
    this._transportDispose?.();
    this.subscriptions.forEach(subscription => subscription.dispose());
    this.subscriptions = [];
  }

  private subscriptions: vscode.Disposable[] = [];
  private _eventContext?: WebviewEventContext;
  private _transportDispose?: () => void;
  private _runners = new Map<string, Runner>();
  private _currentFile: string | undefined;
  private _currentFileDirty = false;

  public resolveWebviewView(view: vscode.WebviewView) {
    this._transportDispose?.();
    const transport = createWebviewContext(
      (message) => {
        Promise.resolve(view.webview.postMessage(message)).catch(error => logger.error('Failed to send Webview message:', error));
      },
      listener => view.webview.onDidReceiveMessage(listener),
    );
    this._eventContext = transport.context;
    const viewDisposal = view.onDidDispose(() => this._transportDispose?.());
    this._transportDispose = () => {
      viewDisposal.dispose();
      transport.dispose();
      this._eventContext = undefined;
      this._transportDispose = undefined;
    };

    transport.context.on(events.webviewReady, () => this._handleReady());
    defineInvokeHandlers(transport.context, requests, {
      runLaunch: message => this._handleRunLaunch(transport.context, message),
      runKill: ({ file }) => this._runners.get(file)?.stopRun(),
      fileOpenInEditor: async ({ path }) => {
        await vscode.window.showTextDocument(vscode.Uri.file(path), {
          selection: new vscode.Selection(0, 0, 0, 0),
        });
      },
      fileSelect: async () => {
        const uri = await vscode.window.showOpenDialog({ title: 'Select File' });
        return { path: uri?.[0].fsPath };
      },
      fileOpenUrl: async ({ url }) => {
        await vscode.env.openExternal(vscode.Uri.parse(url));
      },
      ojSelectProblem: async () => {
        const provider = await vscode.window.showQuickPick<{ label: OJ, value: OJ }>(
          OJNames.map(label => ({ label, value: label })),
          {
            title: 'Import Test Cases from Online Judge',
            placeHolder: 'Select an online judge',
          },
        );
        if (!provider)
          return undefined;

        const examples: Record<OJ, string> = {
          AtCoder: 'abc403_a',
          Codeforces: '2050E',
          Hydro: 'H1026',
          LeetCode: 'two-sum',
          Luogu: 'P2573',
          LibreOJ: '1',
          MXOJ: 'A1',
        };
        const problem = await vscode.window.showInputBox({
          title: `Import Test Cases from ${provider.value}`,
          prompt: 'Enter the problem ID or slug',
          placeHolder: examples[provider.value],
          ignoreFocusOut: true,
        });
        if (!problem)
          return undefined;

        return { provider: provider.value, problem };
      },
      ojFetchSamples: ({ provider, problem }) => this._handleFetchSamples(provider, problem),
    });

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this._extensionContext.extensionUri, 'dist'),
      ],
    };
    view.webview.html = getWebviewHtml({
      serverUrl: process.env.VITE_DEV_SERVER_URL,
      webview: view.webview,
      context: this._extensionContext,
    });
  }

  private _notify<T>(event: Eventa<T>, body: T) {
    this._eventContext?.emit(event, body).catch(error => logger.error(`Failed to emit ${event.id}:`, error));
  }

  private _handleReady() {
    this._notify(events.setup, {
      tasks: Object.entries(getConfiguredTasks()).map(([name, task]) => ({ name, compilable: !!task.compile })),
      extensions: Object.keys(getConfiguredDefaultTask()),
      id: vscode.env.machineId,
      telemetry: vscode.env.isTelemetryEnabled && {
        version,
        vscode_version: vscode.version,
        language: vscode.env.language,
        configured: isConfigured(),
      },
    });
    this._handleActiveEditorChange(vscode.window.activeTextEditor, true);
  }

  private _handleActiveEditorChange(editor: vscode.TextEditor | undefined, force = false) {
    if (editor?.document.uri.scheme !== 'file')
      return;
    const file = editor.document.fileName;
    if (!force && file === this._currentFile)
      return;
    const task = getDefaultTask(file);
    if (task === undefined)
      return;

    if (!this._runners.has(file))
      this._runners.set(file, new Runner(editor.document));

    this._currentFile = file;
    this._currentFileDirty = editor.document.isDirty;
    this._notify(events.contextSwitch, {
      file,
      defaultTask: task,
      isDirty: editor.document.isDirty,
    });
  }

  private _handleDocumentChange(event: vscode.TextDocumentChangeEvent) {
    if (this._currentFile !== event.document.fileName)
      return;
    const { isDirty } = event.document;
    if (isDirty !== this._currentFileDirty) {
      this._currentFileDirty = isDirty;
      this._notify(events.contextStateChanged, { isDirty });
    }
  }

  private _handleFilesRename(event: vscode.FileRenameEvent) {
    for (const file of event.files) {
      const from = file.oldUri.fsPath;
      const to = file.newUri.fsPath;
      const runner = this._runners.get(from);
      if (this._currentFile === from)
        this._currentFile = to;
      if (runner) {
        this._runners.delete(from);
        this._runners.set(to, runner);
        this._notify(events.contextRename, { from, to });
      }
    }
  }

  private async _handleRunLaunch(context: WebviewEventContext, message: RunLaunchMessage) {
    const runner = this._runners.get(message?.file);
    if (!runner || typeof message.task !== 'string' || !['compile', 'execute', 'compile-execute'].includes(message.step))
      throw new Error('Invalid run request');
    if (getAutoSave() && this._currentFileDirty) {
      const saved = await vscode.workspace.save(vscode.Uri.file(message.file));
      if (!saved)
        vscode.window.showWarningMessage('Failed to auto-save file before running. Please save manually.');
    }
    context.signal.throwIfAborted();
    runner.startRun(context, message);
  }

  private async _handleFetchSamples(provider: OJ, problem: string) {
    if (!OJNames.includes(provider) || typeof problem !== 'string')
      throw new Error('Invalid sample request');
    try {
      const result = await OJ_INSTANCE[provider].getProblem(problem);
      return { samples: result.samples };
    } catch (error) {
      logger.error('Failed to fetch samples:', error);
      Promise.resolve(vscode.window.showErrorMessage('Failed to fetch samples', 'Copy Details')).then((action) => {
        if (action === 'Copy Details') {
          return vscode.env.clipboard.writeText(error instanceof Error
            ? error.stack ?? error.message
            : String(error));
        }
      }).catch(notificationError => logger.error(notificationError));
      return {};
    }
  }
}

export function createWebviewProvider(context: vscode.ExtensionContext) {
  const provider = new PanelProvider(context);
  context.subscriptions.push(provider);
  return vscode.window.registerWebviewViewProvider(PanelProvider.VIEW_TYPE, provider, {
    webviewOptions: { retainContextWhenHidden: true },
  });
}

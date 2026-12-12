import type { InvokeFunctionMap } from '@moeru/eventa';
import type { InjectionKey, Ref } from 'vue';
import { defineInvokes } from '@moeru/eventa';
import Consola, { LogLevels } from 'consola/browser';
import { ref } from 'vue';
import { requests } from '../shared/events';
import { createWebviewContext } from '../shared/webview-transport';

export const logger = Consola.withTag('OI Runner++');
logger.options.level = import.meta.env.DEV
  ? LogLevels.verbose
  : LogLevels.info;

export const extension = {} as InvokeFunctionMap<typeof requests>;

let eventContext: ReturnType<typeof createWebviewContext>['context'] | undefined;
let disposeTransport: (() => void) | undefined;

export function initializeWebviewCommunication() {
  if (eventContext)
    return eventContext;

  const vscode = acquireVsCodeApi();
  const transport = createWebviewContext(
    message => vscode.postMessage(message),
    (listener) => {
      const handleMessage = (event: MessageEvent) => listener(event.data);
      window.addEventListener('message', handleMessage);
      return {
        dispose: () => window.removeEventListener('message', handleMessage),
      };
    },
  );

  eventContext = transport.context;
  disposeTransport = transport.dispose;
  Object.assign(extension, defineInvokes(eventContext, requests));
  window.addEventListener('pagehide', disposeWebviewCommunication, { once: true });
  return eventContext;
}

export function disposeWebviewCommunication() {
  window.removeEventListener('pagehide', disposeWebviewCommunication);
  disposeTransport?.();
  disposeTransport = undefined;
  eventContext = undefined;
}

export function getWebviewEventContext() {
  if (!eventContext)
    throw new Error('Webview communication has not been initialized');
  return eventContext;
}

export type Theme = 'dark' | 'light';
export const ThemeInjectKey: InjectionKey<Ref<Theme>> = Symbol('theme');

const fontSize = ref(0);
let fontSizeInitialized = false;
function refreshFontSize() {
  const root = document.documentElement;
  const value = getComputedStyle(root).getPropertyValue('--vscode-editor-font-size');
  const size = Number(value.replace('px', ''));
  if (!Number.isNaN(size))
    fontSize.value = size;
}

/**
 * @returns Reactive current font size of the editor.
 */
export function useFontSize() {
  if (!fontSizeInitialized) {
    fontSizeInitialized = true;
    new MutationObserver(refreshFontSize).observe(
      document.documentElement,
      {
        attributes: true,
        attributeFilter: ['style'],
      },
    );
    refreshFontSize();
  }
  return fontSize;
}

export type RunnerStatus = 'idle' | 'compiling' | 'executing' | 'cancelling';
export type RunnerHint = 'compile-failed' | 'execute-failed' | 'cancelled';

export interface RunnerCase {
  id: string
  stdinFile?: string
  stdoutFile?: string
  diff?: boolean
  exitCode?: number
  duration?: number
}

export interface RunnerState {
  id: string
  file: string
  task: string
  status: RunnerStatus
  case: number
  cases: RunnerCase[]
  hint?: RunnerHint
}

/**
 * Ask user to select one file.
 * @returns Resolves the selected file path, or `undefined` if cancelled.
 */
export async function selectFile() {
  if (!eventContext)
    throw new Error('Webview communication has not been initialized');
  return (await extension.fileSelect()).path;
}

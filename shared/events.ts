import type { ProblemIOSample } from 'un-oj';
import { defineEventa, defineInvokeEventa } from '@moeru/eventa';

export type ConfigLevel = false | 'workspace-folder' | 'workspace' | 'global';

export interface TaskAttributes {
  name: string
  compilable: boolean
}
export type RunStep = 'compile' | 'execute' | 'compile-execute';

export interface IOFileChannel {
  file: string
}
export type IOChannel
  = | string
    | IOFileChannel;

export const OJNames = [
  'AtCoder',
  'Codeforces',
  'Hydro',
  'LeetCode',
  'Luogu',
  'LibreOJ',
  'MXOJ',
] as const;
export type OJ = (typeof OJNames)[number];

interface SetupMessage {
  tasks: TaskAttributes[]
  extensions: string[]
  id: string
  telemetry: false | {
    version: string
    vscode_version: string
    language: string
    configured: ConfigLevel
  }
}

export interface RunLaunchMessage {
  file: string
  task: string
  step: RunStep
  stdin?: IOChannel
  stdout?: IOFileChannel
}

export interface RunExecutionResult {
  stdout?: string
  exitCode: number
  duration: number
  overflow: boolean
}

export const events = {
  webviewReady: defineEventa('webview:ready'),
  setup: defineEventa<SetupMessage>('setup'),
  contextSwitch: defineEventa<{ file: string, defaultTask: string, isDirty: boolean }>('context:switch'),
  contextRename: defineEventa<{ from: string, to: string }>('context:rename'),
  contextStateChanged: defineEventa<{ isDirty: boolean }>('context:state-changed'),
  contextRedirect: defineEventa<{ channel: 'stdin' | 'stdout' }>('context:redirect'),
  runCompiled: defineEventa<{ skipExecuting: boolean }>('run:compiled'),
  runCompileFailed: defineEventa<{ exitCode?: number }>('run:compile-failed'),
  runExecuted: defineEventa<RunExecutionResult>('run:executed'),
  runExecuteFailed: defineEventa('run:execute-failed'),
  runKilled: defineEventa('run:killed'),
} as const;

export const requests = {
  runLaunch: defineInvokeEventa<void, RunLaunchMessage>('run:launch'),
  runKill: defineInvokeEventa<void, { file: string }>('run:kill'),
  fileOpenInEditor: defineInvokeEventa<void, { path: string }>('file:open-in-editor'),
  fileSelect: defineInvokeEventa<{ path?: string }>('file:select'),
  fileOpenUrl: defineInvokeEventa<void, { url: string }>('file:open-url'),
  ojSelectProblem: defineInvokeEventa<{ provider: OJ, problem: string } | undefined, void>('oj:select-problem'),
  ojFetchSamples: defineInvokeEventa<{ samples?: ProblemIOSample[] }, { provider: OJ, problem: string }>('oj:fetch-samples'),
} as const;

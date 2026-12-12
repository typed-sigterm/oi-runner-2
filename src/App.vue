<script setup lang="ts">
import type { TaskAttributes } from '../shared/events';
import type { RunnerState, Theme } from './utils';
import { useMutationObserver } from '@vueuse/core';
import mixpanel from 'mixpanel-browser';
import { nanoid } from 'nanoid';
import { onMounted, onUnmounted, provide, ref, useTemplateRef } from 'vue';
import { events } from '../shared/events';
import Empty from './components/Empty.vue';
import Loading from './components/Loading.vue';
import Runner from './components/Runner.vue';
import TooltipProvider from './components/ui/tooltip/TooltipProvider.vue';
import { disposeWebviewCommunication, initializeWebviewCommunication, logger, ThemeInjectKey } from './utils';

const runner = useTemplateRef('runner');
const loading = ref(true);
const states = new Map<string, RunnerState>();
const state = ref<RunnerState | undefined>();
const sourceDirty = ref(false);

const tasks = ref<TaskAttributes[]>([]);
const extensions = ref<string[]>([]);

const eventContext = initializeWebviewCommunication();

eventContext.on(events.setup, ({ body: data }) => {
  logger.debug('WebView received message:', data);
  if (!data)
    return;
  const load_duration = Math.floor(performance.now());
  tasks.value = data.tasks;
  extensions.value = data.extensions;
  loading.value = false;
  mixpanel.identify(data.id);
  if (data.telemetry)
    mixpanel.track('Launched', { ...data.telemetry, load_duration });
  else
    mixpanel.disable();
});

eventContext.on(events.contextSwitch, ({ body: data }) => {
  if (!data)
    return;
  sourceDirty.value = data.isDirty;
  if (states.has(data.file)) {
    state.value = states.get(data.file)!;
  } else {
    state.value = {
      id: nanoid(),
      file: data.file,
      task: data.defaultTask,
      status: 'idle',
      case: 0,
      cases: [],
    };
    states.set(data.file, state.value);
  }
});
eventContext.on(events.contextRename, ({ body: data }) => {
  if (!data)
    return;
  const current = states.get(data.from);
  if (current) {
    states.delete(data.from);
    states.set(data.to, current);
  }
});
eventContext.on(events.contextStateChanged, ({ body }) => {
  if (!body)
    return;
  sourceDirty.value = body.isDirty;
});
eventContext.on(events.contextRedirect, ({ body }) => {
  if (!body)
    return;
  runner.value?.redirect(body.channel);
});

function trackRunEvent(type: string, overflow?: boolean) {
  const current = state.value;
  if (!current)
    return;
  mixpanel.track('Task', {
    event: type.replace('run:', ''),
    task_name: current.task,
    case_no: current.case + 1,
    stdin_redirected: !!current.cases[current.case]?.stdinFile,
    stdout_redirected: !!current.cases[current.case]?.stdoutFile,
    diff_enabled: !!current.cases[current.case]?.diff,
    output_overflow: overflow,
  });
}
eventContext.on(events.runCompiled, ({ body }) => {
  if (!body)
    return;
  if (state.value)
    state.value.status = body.skipExecuting ? 'idle' : 'executing';
  trackRunEvent('run:compiled');
});
eventContext.on(events.runCompileFailed, () => {
  if (state.value) {
    state.value.status = 'idle';
    state.value.hint = 'compile-failed';
  }
  trackRunEvent('run:compile-failed');
});
eventContext.on(events.runExecuted, ({ body }) => {
  if (!body)
    return;
  if (state.value) {
    state.value.status = 'idle';
    if (body.stdout !== undefined)
      runner.value?.handleExecuteResult(state.value.cases[state.value.case]!.id, body.stdout);
    const currentCase = state.value.cases[state.value.case]!;
    currentCase.exitCode = body.exitCode;
    currentCase.duration = body.duration;
  }
  trackRunEvent('run:executed', body.overflow);
});
eventContext.on(events.runExecuteFailed, () => {
  if (state.value) {
    state.value.status = 'idle';
    state.value.hint = 'execute-failed';
  }
  trackRunEvent('run:execute-failed');
});
eventContext.on(events.runKilled, () => {
  if (state.value) {
    state.value.status = 'idle';
    state.value.hint = 'cancelled';
  }
  trackRunEvent('run:killed');
});

function getTheme(): Theme {
  const kind = document.body.dataset.vscodeThemeKind;
  return kind === 'vscode-light' || kind === 'vscode-high-contrast-light'
    ? 'light'
    : 'dark';
}

const theme = ref(getTheme());
useMutationObserver(
  document.body,
  () => {
    theme.value = getTheme();
  },
  {
    attributeFilter: ['data-vscode-theme-kind'],
  },
);
provide(ThemeInjectKey, theme);

onMounted(() => eventContext.emit(events.webviewReady, undefined));
onUnmounted(disposeWebviewCommunication);
</script>

<template>
  <TooltipProvider>
    <Loading v-if="loading" />
    <Runner v-else-if="state" ref="runner" :state :tasks :source-dirty />
    <Empty v-else :extensions />
  </TooltipProvider>
</template>

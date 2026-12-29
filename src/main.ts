import { install as pluginMonacoEditor } from '@guolao/vue-monaco-editor';
import mixpanel from 'mixpanel-browser';
import * as monaco from 'monaco-editor/editor';
import { createApp } from 'vue';
import App from './App.vue';
import './main.css';
import '@vscode/codicons/dist/codicon.css';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/register.all';

mixpanel.init(import.meta.env.RUNNER_MIXPANEL_TOKEN || 'mock');

createApp(App)
  .use(pluginMonacoEditor, { monaco })
  .mount('#app');

import { builtinModules } from 'node:module';
import path from 'node:path';
import pluginTailwindcss from '@tailwindcss/vite';
import pluginVscode from '@tomjs/vite-plugin-vscode';
import pluginVue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import pluginDevtools from 'vite-plugin-vue-devtools';

export default defineConfig({
  build: {
    chunkSizeWarningLimit: Infinity,
  },

  plugins: [
    pluginVscode({
      recommended: true,
      // https://github.com/tomjs/vite-plugin-vscode/issues/36
      extension: {
        resolve: {
          mainFields: ['module', 'jsnext:main', 'jsnext'],
          conditions: ['module', 'node', 'development|production'],
          builtins: [...builtinModules, /^node:/],
        },
        plugins: [
          {
            name: 'oi-runner:extension-node-platform',
            // The VS Code plugin owns build options, so set the platform through a config hook.
            config: () => ({
              build: {
                rolldownOptions: {
                  platform: 'node',
                  external: ['vscode', ...builtinModules, /^node:/],
                },
              },
            }),
          },
        ],
      },
    }),
    pluginVue({
      template: {
        compilerOptions: {
          isCustomElement: tag => tag.startsWith('vscode-'),
        },
      },
    }),
    pluginTailwindcss(),
    pluginDevtools(),
  ],

  envPrefix: ['RUNNER_'],

  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});

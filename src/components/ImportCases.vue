<script lang="ts">
import type { ProblemIOSample } from 'un-oj';
import type { OJ } from '../../shared/events';
import { IconCloudAltDownloadFilled, IconLoadingLoop } from '@iconify-prerendered/vue-line-md';
import mixpanel from 'mixpanel-browser';
import { ref } from 'vue';
import { extension, logger } from '../utils';
</script>

<script setup lang="ts">
defineProps<{
  disabled?: boolean
}>();

const emit = defineEmits<{
  import: [cases: ProblemIOSample[]]
}>();

const importing = ref(false);
async function handleImport() {
  if (importing.value)
    return;
  importing.value = true;
  const startTime = performance.now();
  let samples: ProblemIOSample[] | undefined;
  let provider: OJ | undefined;
  let problem: string | undefined;
  try {
    const selection = await extension.ojSelectProblem();
    if (!selection)
      return;
    ({ provider, problem } = selection);
    ({ samples } = await extension.ojFetchSamples({ provider, problem }));
    if (samples)
      emit('import', samples);
  } catch (error) {
    logger.error('Failed to fetch samples:', error);
  } finally {
    importing.value = false;
    if (provider && problem) {
      mixpanel.track('Import Cases From OJ', {
        provider,
        problem,
        duration: Math.floor(performance.now() - startTime),
        ok: !!samples,
        imported: samples?.length,
      });
    }
  }
}
</script>

<template>
  <li
    v-bind="$attrs"
    :aria-disabled="disabled || importing"
    title="Import from OJ"
    role="tab"
    @click="!disabled && handleImport()"
  >
    <IconLoadingLoop v-if="importing" />
    <IconCloudAltDownloadFilled v-else />
  </li>
</template>

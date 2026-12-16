<script setup lang="ts">
// Scanned plan under the drawing (tracing aid). World space; never hit-tested, printed or exported.
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { underlayTransform } from '../../model/underlay'

const doc = useDocumentStore()
const u = computed(() => (doc.underlay?.visible ? doc.underlay : null))
</script>

<template>
  <image
    v-if="u"
    class="underlay"
    :href="doc.assets[u.assetId]"
    :width="u.pxWidth"
    :height="u.pxHeight"
    :transform="underlayTransform(u)"
    :opacity="u.opacity"
    preserveAspectRatio="none"
    pointer-events="none"
  />
</template>

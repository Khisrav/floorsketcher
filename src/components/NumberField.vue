<script setup lang="ts">
import { ref, watch } from 'vue'
import { formatLength, parseLength } from '../model/units'
import type { Units } from '../model/types'

/**
 * Numeric input. kind="length": value in mm, shown/typed in document units (supports "2.4m",
 * "2400+150"). kind="number": plain number (e.g. degrees). Commits on Enter/blur; ↑/↓ step.
 */
const props = defineProps<{
  modelValue: number
  kind?: 'length' | 'number'
  units?: Units
  step?: number
  min?: number
  max?: number
  suffix?: string
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [v: number] }>()

const text = ref('')
const focused = ref(false)
const fmt = (v: number) =>
  props.kind === 'number' || !props.units
    ? String(Math.round(v * 100) / 100)
    : formatLength(v, props.units)

watch(
  () => [props.modelValue, props.units],
  () => {
    if (!focused.value) text.value = fmt(props.modelValue)
  },
  { immediate: true },
)

function parse(s: string): number | null {
  if (props.kind === 'number' || !props.units) {
    const v = parseLength(s, 'mm')
    return v
  }
  return parseLength(s, props.units)
}
function clamp(v: number) {
  if (props.min !== undefined) v = Math.max(props.min, v)
  if (props.max !== undefined) v = Math.min(props.max, v)
  return v
}
function commit() {
  const v = parse(text.value)
  if (v === null || !Number.isFinite(v)) {
    text.value = fmt(props.modelValue)
    return
  }
  const c = clamp(v)
  if (Math.abs(c - props.modelValue) > 1e-9) emit('update:modelValue', c)
  text.value = fmt(c)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    commit()
    ;(e.target as HTMLInputElement).select()
  } else if (e.key === 'Escape') {
    text.value = fmt(props.modelValue)
    ;(e.target as HTMLInputElement).blur()
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    const base = props.step ?? (props.kind === 'number' ? 1 : 10)
    const s = (e.shiftKey ? base * 10 : base) * (e.key === 'ArrowUp' ? 1 : -1)
    const c = clamp(props.modelValue + s)
    emit('update:modelValue', c)
    text.value = fmt(c)
  }
}
</script>

<template>
  <div class="relative w-full">
    <input
      v-model="text"
      class="input pr-8"
      :disabled="disabled"
      inputmode="decimal"
      @focus="focused = true; ($event.target as HTMLInputElement).select()"
      @blur="focused = false; commit()"
      @keydown="onKey"
    />
    <span class="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-slate-400">
      {{ suffix ?? (kind === 'number' ? '' : units) }}
    </span>
  </div>
</template>

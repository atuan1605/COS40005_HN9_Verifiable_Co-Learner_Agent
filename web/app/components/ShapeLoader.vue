<script setup lang="ts">
// A loader for loading screens: a dot runs round a circle, triangle or square
// while a gap in the outline chases it. Drawn at 44px; `size` scales it.
// After Aaron Iker's "Loaders" pen (codepen.io/aaroniker/pen/omvYNZ).
const props = withDefaults(defineProps<{
  shape?: 'circle' | 'triangle' | 'square'
  size?: number
}>(), { shape: 'square', size: 44 })
</script>

<template>
  <span
    class="shape-loader"
    :class="`shape-loader--${props.shape}`"
    :style="{ zoom: props.size / 44 }"
    data-shape-loader
    aria-hidden="true"
  >
    <svg v-if="props.shape === 'circle'" viewBox="0 0 80 80">
      <circle cx="40" cy="40" r="32" />
    </svg>
    <svg v-else-if="props.shape === 'triangle'" viewBox="0 0 86 80">
      <polygon points="43 8 79 72 7 72" />
    </svg>
    <svg v-else viewBox="0 0 80 80">
      <rect x="8" y="8" width="64" height="64" />
    </svg>
  </span>
</template>

<style scoped>
.shape-loader {
  --path: var(--color-ink-900);
  --dot: var(--color-brand-500);
  --duration: 3s;
  --ease: cubic-bezier(0.785, 0.135, 0.15, 0.86);
  position: relative;
  display: inline-block;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
}
.shape-loader::before {
  content: '';
  position: absolute;
  top: 37px;
  left: 19px;
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dot);
  transform: translate(-18px, -18px);
  animation: shape-dot-rect var(--duration) var(--ease) infinite;
}
.shape-loader svg {
  display: block;
  width: 100%;
  height: 100%;
}
.shape-loader circle,
.shape-loader polygon,
.shape-loader rect {
  fill: none;
  stroke: var(--path);
  stroke-width: 10px;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.shape-loader circle {
  stroke-dasharray: 150 50 150 50;
  stroke-dashoffset: 75;
  animation: shape-path-circle var(--duration) var(--ease) infinite;
}
.shape-loader polygon {
  stroke-dasharray: 145 76 145 76;
  stroke-dashoffset: 0;
  animation: shape-path-triangle var(--duration) var(--ease) infinite;
}
.shape-loader rect {
  stroke-dasharray: 192 64 192 64;
  stroke-dashoffset: 0;
  animation: shape-path-rect var(--duration) var(--ease) infinite;
}
.shape-loader--triangle {
  width: 48px;
}
.shape-loader--triangle::before {
  left: 21px;
  transform: translate(-10px, -18px);
  animation-name: shape-dot-triangle;
}

@keyframes shape-path-triangle {
  33% { stroke-dashoffset: 74; }
  66% { stroke-dashoffset: 147; }
  100% { stroke-dashoffset: 221; }
}
@keyframes shape-dot-triangle {
  33% { transform: translate(0, 0); }
  66% { transform: translate(10px, -18px); }
  100% { transform: translate(-10px, -18px); }
}
@keyframes shape-path-rect {
  25% { stroke-dashoffset: 64; }
  50% { stroke-dashoffset: 128; }
  75% { stroke-dashoffset: 192; }
  100% { stroke-dashoffset: 256; }
}
@keyframes shape-dot-rect {
  25% { transform: translate(0, 0); }
  50% { transform: translate(18px, -18px); }
  75% { transform: translate(0, -36px); }
  100% { transform: translate(-18px, -18px); }
}
@keyframes shape-path-circle {
  25% { stroke-dashoffset: 125; }
  50% { stroke-dashoffset: 175; }
  75% { stroke-dashoffset: 225; }
  100% { stroke-dashoffset: 275; }
}
</style>

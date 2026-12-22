import { renderPufferSvg } from '../data/buddies.js';

// Centerpiece Minecraft Pufferfish widget with sleep zzz, inflation wobble, and POP! spike burst.
export function renderPufferStage({ mode = 'sleep', dangerLevel = 0, popped = false, size = 148 } = {}) {
  let state = 'sleep';
  let stageClass = 'puffer-stage--sleep';

  if (mode === 'active') {
    if (popped) {
      state = 'full';
      stageClass = 'puffer-stage--pop';
    } else if (dangerLevel >= 2) {
      state = 'full';
      stageClass = 'puffer-stage--danger';
    } else if (dangerLevel === 1) {
      state = 'half';
      stageClass = 'puffer-stage--half';
    } else {
      state = 'calm';
      stageClass = 'puffer-stage--calm';
    }
  }

  const zzzHtml = mode === 'sleep'
    ? `<div class="puffer-zzz" aria-hidden="true"><span>z</span><span>z</span><span>z</span></div>`
    : '';

  const burstHtml = popped
    ? `<div class="puffer-burst" aria-hidden="true">${
        Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join('')
      }<span class="puffer-pop-word">POP!</span></div>`
    : '';

  return `
    <div class="puffer-stage ${stageClass}">
      ${zzzHtml}
      <div class="puffer-halo" aria-hidden="true"></div>
      <div class="puffer-sprite-wrap">
        ${renderPufferSvg(state, size)}
      </div>
      ${burstHtml}
      <div class="puffer-shadow" aria-hidden="true"></div>
    </div>
  `;
}

import pufferPhotoUrl from '../assets/puffer-photo.jpeg';

// Small square pixel-framed thumbnail of the custom puffer photo (used in menus).
export function renderPufferThumb(size = 24) {
  return `<span class="puffer-thumb" style="width:${size}px;height:${size}px;"><img src="${pufferPhotoUrl}" alt="Puffer" draggable="false" /></span>`;
}

// Centerpiece custom Puffer widget with sleep zzz, perimeter spikes, inflation wobble, and POP! burst.
export function renderPufferStage({ mode = 'sleep', dangerLevel = 0, popped = false, size = 148 } = {}) {
  let stageClass = 'puffer-stage--sleep';

  if (mode === 'active') {
    if (popped) {
      stageClass = 'puffer-stage--pop';
    } else if (dangerLevel >= 2) {
      stageClass = 'puffer-stage--danger';
    } else if (dangerLevel === 1) {
      stageClass = 'puffer-stage--half';
    } else {
      stageClass = 'puffer-stage--calm';
    }
  }

  const frameH = size;
  const frameW = Math.round(size * 0.68);

  const zzzHtml = mode === 'sleep'
    ? `<div class="puffer-zzz" aria-hidden="true"><span>z</span><span>z</span><span>z</span></div>`
    : '';

  const spikesHtml = `<div class="puffer-spikes" aria-hidden="true">${
    Array.from({ length: 8 }, (_, i) => `<span class="puffer-spike" style="--s:${i}"></span>`).join('')
  }</div>`;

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
        <div class="puffer-photo-frame" style="--pf-w:${frameW}px; --pf-h:${frameH}px;">
          ${spikesHtml}
          <img class="puffer-photo" src="${pufferPhotoUrl}" alt="Puffer" draggable="false" />
        </div>
      </div>
      ${burstHtml}
      <div class="puffer-shadow" aria-hidden="true"></div>
    </div>
  `;
}

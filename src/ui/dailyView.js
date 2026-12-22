import { TIER_META } from '../data/prompts.js';
import {
  getTodayKey,
  getDiveNumber,
  getDailyPrompts,
  getDepthBand,
  getDailyHistory,
  saveDailyResult,
  buildDailyShareCard,
  scoreDailyAnswer
} from '../game/daily.js';
import { sfx } from '../audio/sfx.js';

const CLOCK_SEC = 25;

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createDailyView(container, { onBackToParty, onToast }) {
  const dateKey = getTodayKey();
  const diveNum = getDiveNumber(dateKey);
  const prompts = getDailyPrompts(dateKey);
  const saved = getDailyHistory()[dateKey];

  let idx = 0;
  let results = saved ? [...saved.results] : [];
  let timer = null;
  let timeLeft = CLOCK_SEC;
  let phase = saved ? 'summary' : 'intro'; // 'intro' | 'playing' | 'summary'

  const clearTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  const finishPrompt = (inputText) => {
    clearTimer();
    const p = prompts[idx];
    const scored = scoreDailyAnswer(p, inputText);
    const krillionAns = p.answers.find(a => a.tier === 'krillion')?.name || '—';
    results.push({
      prompt: p.prompt,
      answer: scored.displayName,
      tier: scored.tier,
      points: scored.points,
      krillion: krillionAns
    });
    if (scored.valid) sfx.pass(scored.tier);
    else sfx.wrong();

    idx += 1;
    if (idx >= prompts.length) {
      const total = results.reduce((sum, r) => sum + r.points, 0);
      saveDailyResult(dateKey, results, total);
      phase = 'summary';
      sfx.win();
      render();
    } else {
      startClock();
      render();
    }
  };

  const startClock = () => {
    clearTimer();
    timeLeft = CLOCK_SEC;
    timer = setInterval(() => {
      timeLeft -= 0.1;
      const numEl = container.querySelector('#daily-clock-num');
      const fillEl = container.querySelector('#daily-clock-fill');
      if (numEl) numEl.textContent = `${Math.max(0, Math.ceil(timeLeft))}s`;
      if (fillEl) fillEl.style.width = `${Math.max(0, (timeLeft / CLOCK_SEC) * 100)}%`;
      if (timeLeft <= 0) {
        finishPrompt('');
      }
    }, 100);
  };

  const render = () => {
    if (phase === 'intro') {
      container.innerHTML = `
        <main class="daily-shell">
          <div class="daily-intro-hero">
            <div class="eyebrow" style="color:#0b1526; background:rgba(232,241,255,0.75); display:inline-block; padding:2px 10px;">
              DIVE #${diveNum} · ${dateKey}
            </div>
            <h1 class="ds-title ds-title--daily">MINEKRILLION</h1>
            <div class="daily-intro-sub">7 prompts · 25 seconds each · rarer answers dig deeper</div>
          </div>

          <section class="pf-panel" style="width:min(480px, 100%); text-align:center;">
            <p style="font-size:20px; margin:4px 0 16px; color:var(--color-foam);">
              Same 7 Minecraft questions for everyone today. Common picks float at the surface. Niche cuts drop you straight to Bedrock!
            </p>
            <button class="ds-begin-btn" id="btn-daily-start">▼ BEGIN DESCENT ▼</button>
            <div style="margin-top:12px;">
              <button class="btn-flat" id="btn-daily-back">← BACK TO PUFFER PARTY</button>
            </div>
          </section>
        </main>
      `;
      container.querySelector('#btn-daily-start').onclick = () => {
        results = [];
        idx = 0;
        phase = 'playing';
        startClock();
        render();
      };
      container.querySelector('#btn-daily-back').onclick = onBackToParty;
      return;
    }

    if (phase === 'playing') {
      const p = prompts[idx];
      const totalPts = results.reduce((sum, r) => sum + r.points, 0);
      container.innerHTML = `
        <main class="daily-shell">
          <section class="pf-panel" style="width:min(640px, 100%);">
            <div class="pf-panel-head">
              <h2>PROMPT ${idx + 1} / 7</h2>
              <span class="meta-pill meta-pill--cyan">${totalPts * 10}m DEPTH</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <span class="field-label" style="margin:0;">${p.pack.toUpperCase()} PACK</span>
              <span id="daily-clock-num" style="font-size:24px; color:var(--color-tier-krillion);">${Math.ceil(timeLeft)}s</span>
            </div>
            <div class="daily-meter-bar">
              <div class="daily-meter-fill" id="daily-clock-fill" style="width:${(timeLeft / CLOCK_SEC) * 100}%"></div>
            </div>
            <h1 style="font-size:34px; margin:12px 0 18px; letter-spacing:0.04em;">${escapeHtml(p.prompt)}</h1>
            <form class="answer-form is-my-turn" id="daily-form">
              <input id="daily-input" class="ds-input" autocomplete="off" spellcheck="false" placeholder="rarest Minecraft answer…" />
              <button class="ds-dive-btn" type="submit">LOCK IN</button>
            </form>
            <div style="display:flex; justify-content:space-between; margin-top:14px;">
              <button class="btn-flat" id="btn-daily-skip">SKIP</button>
              <button class="btn-flat" id="btn-daily-exit">← PUFFER PARTY</button>
            </div>
          </section>
        </main>
      `;
      const inp = container.querySelector('#daily-input');
      inp.focus();
      container.querySelector('#daily-form').onsubmit = (e) => {
        e.preventDefault();
        finishPrompt(inp.value.trim());
      };
      container.querySelector('#btn-daily-skip').onclick = () => finishPrompt('');
      container.querySelector('#btn-daily-exit').onclick = () => { clearTimer(); onBackToParty(); };
      return;
    }

    // Summary / Dive Log
    const totalPts = results.reduce((sum, r) => sum + r.points, 0);
    const band = getDepthBand(totalPts);
    const shareText = buildDailyShareCard(dateKey, results, totalPts);

    container.innerHTML = `
      <main class="daily-shell">
        <section class="pf-panel" style="width:min(680px, 100%);">
          <div class="pf-panel-head">
            <h2>DIVE LOG · #${diveNum}</h2>
            <span class="meta-pill meta-pill--cyan">${totalPts * 10}m · ${totalPts} PTS</span>
          </div>
          <div style="text-align:center; padding:6px 0 10px;">
            <div class="eyebrow">${band.zone}</div>
            <h2 class="dialog-title" style="font-size:48px;">${band.label}</h2>
          </div>
          <div class="daily-results-grid">
            ${results.map((r, i) => `
              <div class="daily-res-row">
                <span style="color:var(--color-lumen-cyan);">${i + 1}</span>
                <div>
                  <div style="font-size:18px; color:var(--color-foam);">${escapeHtml(r.prompt)}</div>
                  <div style="font-size:15px; color:var(--color-drift);">
                    You: <strong style="color:${TIER_META[r.tier]?.color || '#e8f1ff'}">${escapeHtml(r.answer || 'MISS')}</strong> · Gem: <span style="color:var(--color-tier-krillion)">${escapeHtml(r.krillion)}</span>
                  </div>
                </div>
                <span class="tier-tag tier-tag--${r.tier}">${r.points}m</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:16px;">
            <button class="ds-begin-btn" id="btn-copy-daily" style="width:auto; padding:10px 24px;">COPY RESULT CARD</button>
            <button class="btn-flat" id="btn-daily-replay">PRACTICE AGAIN</button>
            <button class="ds-dive-btn" id="btn-daily-party">PLAY PUFFER PARTY</button>
          </div>
        </section>
      </main>
    `;

    container.querySelector('#btn-copy-daily').onclick = async () => {
      try {
        await navigator.clipboard.writeText(shareText);
        onToast('Result card copied!');
      } catch {
        onToast('Copied: ' + shareText.split('\n')[0]);
      }
    };
    container.querySelector('#btn-daily-replay').onclick = () => {
      results = [];
      idx = 0;
      phase = 'playing';
      startClock();
      render();
    };
    container.querySelector('#btn-daily-party').onclick = onBackToParty;
  };

  render();

  return {
    destroy() {
      clearTimer();
    }
  };
}

import { TIER_META } from '../data/prompts.js';
import { getSuggestions } from '../game/matcher.js';
import {
  TIER_FLAVOR,
  getTodayKey,
  getDiveNumber,
  getDailyPrompts,
  getDepthBand,
  groupAnswersByTier,
  resolvePromptForResult,
  getDailyHistory,
  saveDailyResult,
  buildDailyShareCard,
  makeDailyMiss,
  scoreDailyAnswer
} from '../game/daily.js';
import { sfx } from '../audio/sfx.js';

const CLOCK_SEC = 25;
const MAX_DAILY_METERS = 7000;

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTierBreakdownHtml(promptObj, highlightCanonicalId = null, highlightAnswerName = null) {
  if (!promptObj) return `<div style="color:var(--color-drift); font-size:15px;">Answer list unavailable.</div>`;
  const groups = groupAnswersByTier(promptObj);
  const targetName = highlightAnswerName ? String(highlightAnswerName).toLowerCase() : null;

  return `
    <div class="tier-breakdown">
      ${groups.map(g => `
        <div class="tb-group">
          <div class="tb-head" style="color:${g.meta.color};">
            <span>${g.meta.badge} ${g.meta.label} · ${g.meta.points * 10}m</span>
            <span>${g.items.length}</span>
          </div>
          <div class="tb-chips">
            ${g.items.map(item => {
              const isMine = (highlightCanonicalId && item.canonicalId === highlightCanonicalId)
                || (!highlightCanonicalId && targetName && item.name.toLowerCase() === targetName);
              return `<span class="tb-chip ${isMine ? 'is-mine' : ''}" style="color:${isMine ? '#050a14' : g.meta.color}; background:${isMine ? g.meta.color : 'rgba(11, 21, 38, 0.9)'};">${escapeHtml(item.name)}</span>`;
            }).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

export function createDailyView(container, { onBackToParty, onToast }) {
  const dateKey = getTodayKey();
  const diveNum = getDiveNumber(dateKey);
  const prompts = getDailyPrompts(dateKey);
  const saved = getDailyHistory()[dateKey];

  let idx = 0;
  let results = saved ? [...saved.results] : [];
  let lastReveal = null;
  let revealExpanded = false;
  let expandedRows = new Set();
  let timer = null;
  let timeLeft = CLOCK_SEC;
  let revealKeyHandler = null;
  let hintDebounce = null;
  let currentSuggestions = []; // [{ canonicalId, displayName }]
  let phase = saved ? 'summary' : 'intro'; // 'intro' | 'playing' | 'reveal' | 'summary'

  const clearTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  const clearHintDebounce = () => {
    if (hintDebounce) {
      clearTimeout(hintDebounce);
      hintDebounce = null;
    }
  };

  const detachRevealKey = () => {
    if (revealKeyHandler) {
      document.removeEventListener('keydown', revealKeyHandler);
      revealKeyHandler = null;
    }
  };

  const renderHintBar = (suggestions, inputEl, feedbackEl, hintsEl) => {
    currentSuggestions = suggestions || [];
    if (!hintsEl) return;
    if (!currentSuggestions.length) {
      hintsEl.innerHTML = '';
      return;
    }
    hintsEl.innerHTML = `
      <span class="hint-label">DID YOU MEAN:</span>
      ${currentSuggestions.map((s, i) => `
        <button type="button" class="hint-chip" data-hint-name="${escapeHtml(s.displayName)}">
          ${escapeHtml(s.displayName)}${i === 0 ? '<span class="hint-kbd">TAB</span>' : ''}
        </button>
      `).join('')}
    `;
    hintsEl.querySelectorAll('.hint-chip').forEach(btn => {
      // Prevent blur before click fills input on desktop & mobile
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
      });
      btn.onclick = () => {
        inputEl.value = btn.dataset.hintName;
        renderHintBar([], inputEl, feedbackEl, hintsEl);
        if (feedbackEl) feedbackEl.textContent = '';
        inputEl.focus();
      };
    });
  };

  const advanceFromReveal = () => {
    detachRevealKey();
    idx += 1;
    revealExpanded = false;
    if (idx >= prompts.length) {
      const total = results.reduce((sum, r) => sum + r.points, 0);
      saveDailyResult(dateKey, results, total);
      phase = 'summary';
      sfx.win();
      render();
    } else {
      phase = 'playing';
      startClock();
      render();
    }
  };

  const completePrompt = (scored) => {
    clearTimer();
    clearHintDebounce();
    currentSuggestions = [];
    const p = prompts[idx];
    const krillions = p.answers.filter(a => a.tier === 'krillion').map(a => a.name);
    const krillionAns = krillions[0] || '—';
    const entry = {
      promptId: p.id,
      prompt: p.prompt,
      pack: p.pack,
      rawInput: scored.rawInput,
      answer: scored.displayName,
      canonicalId: scored.canonicalId,
      tier: scored.tier,
      points: scored.points,
      krillion: krillionAns,
      krillions
    };
    results.push(entry);
    lastReveal = { entry, promptObj: p };
    revealExpanded = false;
    phase = 'reveal';

    if (scored.valid) sfx.pass(scored.tier);
    else sfx.wrong();

    render();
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
        completePrompt(makeDailyMiss(''));
      }
    }, 100);
  };

  const render = () => {
    detachRevealKey();
    clearHintDebounce();

    if (phase === 'intro') {
      container.innerHTML = `
        <main class="daily-shell">
          <div class="daily-intro-hero">
            <div class="eyebrow" style="color:#0b1526; background:rgba(232,241,255,0.75); display:inline-block; padding:2px 10px;">
              DIVE #${diveNum} · ${dateKey}
            </div>
            <h1 class="ds-title ds-title--daily">SCIKRILLION</h1>
            <div class="daily-intro-sub">7 prompts · 25 seconds each · rarer answers dive deeper</div>
          </div>

          <section class="pf-panel" style="width:min(480px, 100%); text-align:center;">
            <p style="font-size:20px; margin:4px 0 16px; color:var(--color-foam);">
              Same 7 General Science &amp; IAL Unit 1 questions for everyone today. See your exact rarity tier after every answer and dive straight to the Hadal Trench!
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
        expandedRows.clear();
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
      currentSuggestions = [];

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
            <h1 style="font-size:34px; margin:12px 0 12px; letter-spacing:0.04em;">${escapeHtml(p.prompt)}</h1>
            <div id="daily-feedback" class="daily-feedback" aria-live="polite"></div>
            <div id="daily-hints" class="hint-bar" aria-live="polite"></div>
            <form class="answer-form is-my-turn" id="daily-form">
              <input id="daily-input" class="ds-input" autocomplete="off" spellcheck="false" placeholder="rarest science answer…" />
              <button class="ds-dive-btn" type="submit">LOCK IN</button>
            </form>
            <div style="display:flex; justify-content:space-between; margin-top:14px;">
              <button class="btn-flat" id="btn-daily-skip">SKIP</button>
              <button class="btn-flat" id="btn-daily-exit">← PUFFER PARTY</button>
            </div>
          </section>
        </main>
      `;
      const form = container.querySelector('#daily-form');
      const inp = container.querySelector('#daily-input');
      const feedbackEl = container.querySelector('#daily-feedback');
      const hintsEl = container.querySelector('#daily-hints');
      inp.focus();

      inp.addEventListener('input', () => {
        if (feedbackEl.textContent) feedbackEl.textContent = '';
        clearHintDebounce();
        const val = inp.value;
        hintDebounce = setTimeout(() => {
          const list = getSuggestions(p, val, { limit: 3 });
          renderHintBar(list, inp, feedbackEl, hintsEl);
        }, 80);
      });

      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && currentSuggestions.length > 0) {
          e.preventDefault();
          inp.value = currentSuggestions[0].displayName;
          renderHintBar([], inp, feedbackEl, hintsEl);
          feedbackEl.textContent = '';
          inp.focus();
        }
      });

      form.onsubmit = (e) => {
        e.preventDefault();
        const val = inp.value.trim();
        if (!val) return;
        const scored = scoreDailyAnswer(p, val);
        if (scored.valid) {
          completePrompt(scored);
          return;
        }
        // Invalid answer: do NOT advance or stop the timer!
        sfx.wrong();
        form.classList.remove('shake-x');
        void form.offsetWidth;
        form.classList.add('shake-x');
        feedbackEl.textContent = 'Not in list';
        renderHintBar(scored.suggestions || [], inp, feedbackEl, hintsEl);
        inp.focus();
        inp.select();
      };

      container.querySelector('#btn-daily-skip').onclick = () => completePrompt(makeDailyMiss(''));
      container.querySelector('#btn-daily-exit').onclick = () => {
        clearTimer();
        clearHintDebounce();
        onBackToParty();
      };
      return;
    }

    if (phase === 'reveal' && lastReveal) {
      const { entry, promptObj } = lastReveal;
      const meta = TIER_META[entry.tier] || TIER_META.miss;
      const totalPts = results.reduce((sum, r) => sum + r.points, 0);
      const totalMeters = totalPts * 10;
      const pct = Math.min(100, (totalMeters / MAX_DAILY_METERS) * 100);
      const band = getDepthBand(totalPts);
      const isLast = idx === prompts.length - 1;
      const flavor = TIER_FLAVOR[entry.tier] || '';

      const answerDisplay = entry.tier === 'miss'
        ? (entry.rawInput
            ? `<span class="reveal-ans-miss">MISS · NO MATCH (“${escapeHtml(entry.rawInput)}”)</span>`
            : `<span class="reveal-ans-miss">MISS · OUT OF TIME / SKIPPED</span>`)
        : `<span class="reveal-ans-good" style="color:${meta.color};">${escapeHtml(entry.answer)}</span>`;

      container.innerHTML = `
        <main class="daily-shell">
          <section class="pf-panel reveal-card" style="width:min(680px, 100%);">
            <div class="pf-panel-head">
              <h2>RESULT ${idx + 1} / 7</h2>
              <span class="meta-pill meta-pill--cyan">${totalMeters}m / 7,000m</span>
            </div>
            <div class="field-label" style="margin-bottom:4px;">${escapeHtml(entry.prompt)}</div>

            <div class="reveal-hero" style="border-color:${meta.color};">
              <div class="reveal-tier-stamp" style="color:${meta.color};">
                ${meta.badge} ${meta.label}
              </div>
              <div class="reveal-depth-gain" style="color:${meta.color};">
                +${entry.points * 10}m <span style="font-size:20px; color:var(--color-drift);">(+${entry.points} pts)</span>
              </div>
              <div class="reveal-answer-line">${answerDisplay}</div>
              <div class="reveal-flavor">${escapeHtml(flavor)}</div>
            </div>

            <div class="depth-track-wrap">
              <div style="display:flex; justify-content:space-between; font-size:14px; letter-spacing:0.12em;">
                <span style="color:var(--color-drift);">ZONE: <strong style="color:var(--color-foam);">${band.zone}</strong></span>
                <span style="color:var(--color-lumen-cyan);">${totalMeters}m TOTAL</span>
              </div>
              <div class="daily-meter-bar" style="margin:6px 0 12px;">
                <div class="daily-meter-fill" style="width:${pct}%;"></div>
              </div>
            </div>

            <div class="recap-gem-box">
              <div class="field-label" style="color:var(--color-tier-krillion); margin:0;">⭐ ONE IN A KRILLION</div>
              <div style="font-size:26px; color:var(--color-tier-krillion); margin-top:2px;">
                ${escapeHtml((entry.krillions || [entry.krillion]).join(' · '))}
              </div>
            </div>

            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:12px;">
              <button class="btn-flat" id="btn-reveal-toggle">
                ${revealExpanded ? 'HIDE ALL ANSWERS ▴' : `VIEW ALL ANSWERS (${promptObj.answers.length}) ▾`}
              </button>
              <button class="ds-begin-btn" id="btn-reveal-next" style="width:auto; padding:10px 28px 8px;">
                ${isLast ? 'VIEW DIVE LOG →' : `NEXT PROMPT (${idx + 2}/7) →`}
              </button>
            </div>

            ${revealExpanded ? renderTierBreakdownHtml(promptObj, entry.canonicalId, entry.answer) : ''}
          </section>
        </main>
      `;

      container.querySelector('#btn-reveal-toggle').onclick = () => {
        revealExpanded = !revealExpanded;
        render();
      };
      container.querySelector('#btn-reveal-next').onclick = advanceFromReveal;

      revealKeyHandler = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          advanceFromReveal();
        }
      };
      document.addEventListener('keydown', revealKeyHandler);
      return;
    }

    // Summary / Dive Log
    const totalPts = results.reduce((sum, r) => sum + r.points, 0);
    const band = getDepthBand(totalPts);
    const shareText = buildDailyShareCard(dateKey, results, totalPts);

    container.innerHTML = `
      <main class="daily-shell">
        <section class="pf-panel" style="width:min(720px, 100%);">
          <div class="pf-panel-head">
            <h2>DIVE LOG · #${diveNum}</h2>
            <span class="meta-pill meta-pill--cyan">${totalPts * 10}m · ${totalPts} PTS</span>
          </div>
          <div style="text-align:center; padding:6px 0 10px;">
            <div class="eyebrow">${band.zone}</div>
            <h2 class="dialog-title" style="font-size:48px;">${band.label}</h2>
            <div class="daily-emoji-strip" aria-label="Round tiers">
              ${results.map((r, i) => {
                const m = TIER_META[r.tier] || TIER_META.miss;
                return `<span class="daily-emoji-cell" style="border-color:${m.color};" title="Q${i + 1}: ${m.label} (${r.points * 10}m)">${m.badge}</span>`;
              }).join('')}
            </div>
          </div>
          <div class="daily-results-grid">
            ${results.map((r, i) => {
              const pObj = resolvePromptForResult(r);
              const meta = TIER_META[r.tier] || TIER_META.miss;
              const isOpen = expandedRows.has(i);
              return `
                <div class="daily-res-wrap">
                  <button type="button" class="daily-res-row daily-res-btn" data-expand-idx="${i}">
                    <span style="color:var(--color-lumen-cyan);">${i + 1}</span>
                    <div style="text-align:left; min-width:0;">
                      <div style="font-size:18px; color:var(--color-foam);">${escapeHtml(r.prompt)}</div>
                      <div style="font-size:15px; color:var(--color-drift);">
                        You: <strong style="color:${meta.color};">${escapeHtml(r.answer || 'MISS')}</strong>
                        · Gem: <span style="color:var(--color-tier-krillion);">${escapeHtml(r.krillion)}</span>
                      </div>
                    </div>
                    <div style="display:flex; flex-direction:column; align-items:flex-end; gap:3px;">
                      <span class="tier-tag tier-tag--${r.tier}">${meta.label.split(' ')[0]} · ${r.points * 10}m</span>
                      <span style="font-size:13px; color:var(--color-drift);">${isOpen ? 'HIDE ▴' : 'ALL ANSWERS ▾'}</span>
                    </div>
                  </button>
                  ${isOpen ? renderTierBreakdownHtml(pObj, r.canonicalId, r.answer) : ''}
                </div>
              `;
            }).join('')}
          </div>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:16px;">
            <button class="ds-begin-btn" id="btn-copy-daily" style="width:auto; padding:10px 24px;">COPY RESULT CARD</button>
            <button class="btn-flat" id="btn-daily-replay">PRACTICE AGAIN</button>
            <button class="ds-dive-btn" id="btn-daily-party">PLAY PUFFER PARTY</button>
          </div>
        </section>
      </main>
    `;

    container.querySelectorAll('[data-expand-idx]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.expandIdx);
        if (expandedRows.has(i)) expandedRows.delete(i);
        else expandedRows.add(i);
        render();
      };
    });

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
      expandedRows.clear();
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
      clearHintDebounce();
      detachRevealKey();
    }
  };
}

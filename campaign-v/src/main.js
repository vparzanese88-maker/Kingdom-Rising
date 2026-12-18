// Entry point. Bundled by build.mjs into dist/game.js.
import './ui/styles.css';
import { Game } from './game.js';
import { installFixtures } from './dev/fixtures.js';
import { installEmbedGuard } from './core/embed.js';

function boot() {
  installEmbedGuard(window); // in an iframe (itch.io): the wheel and keys never scroll the page around the game
  const params = Object.fromEntries(new URLSearchParams(location.search).entries());
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');
  const bootEl = document.getElementById('boot');
  const game = new Game(canvas, uiRoot, params);
  window.__game = game; // for tests and debugging
  installFixtures(game); // window.__fixtures — schema-true test entities (dev/test only)
  game.init().then(() => {
    if (bootEl) { bootEl.style.opacity = '0'; setTimeout(() => bootEl.remove(), 700); }
  }).catch((err) => {
    console.error(err);
    const e = document.getElementById('boot-error');
    const s = document.getElementById('boot-status');
    if (s) s.textContent = 'The heavens failed to assemble.';
    if (e) { e.style.display = 'block'; e.textContent = String(err && err.stack ? err.stack : err) + '\n\nThis game needs a browser with WebGL 2 (a recent Chrome, Edge, Firefox or Safari).'; }
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

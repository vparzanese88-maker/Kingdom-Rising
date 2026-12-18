// LEAVING A RUN FOR THE TITLE — one path for the pause menu's "Exit to Title" and the ending card's "Return to the
// title", so neither can throw away a world (or an ending and its experience). Owner: ui-core.
//
//   const exitToTitle = createExitToTitle(game, ui, menus, fate)
//   await exitToTitle({onCommit?}) → true if the run was left
// The world is saved first through menus.autosave (the autosave and the run's own slot). With Settings → Autosave
// off the player is asked: Save and exit / Exit without saving / Stay. A people's end that is still being written
// (fate.js) is finished before the title appears, and a fallen world is sealed with the god's growth (fate.settle). onCommit() runs once the player has committed to leaving.

export function createExitToTitle(game, ui, menus, fate) {
  let leaving = false;
  return async function exitToTitle(opts = {}) {
    if (leaving || game.mode !== 'play') return false;
    let save = true;
    if (game.settings.get('autosave') === false) {
      // the player switched autosave off: never write a save behind their back, never lose a world silently
      leaving = true;   // (one question at a time)
      let choice;
      try {
        choice = await ui.modal({ title: 'Leave this world?', text: 'Autosave is switched off. Anything that has happened since your last save will be forgotten unless you save now.',
          options: [{ id: 'save', label: 'Save and exit', primary: true }, { id: 'discard', label: 'Exit without saving', danger: true }, { id: 'cancel', label: 'Stay', cancel: true }] });
      } finally { leaving = false; }
      if (choice !== 'save' && choice !== 'discard') return false;
      if (game.mode !== 'play') return false;
      save = choice === 'save';
    }
    leaving = true;
    try {
      if (opts.onCommit) opts.onCommit();
      // the end still being written is finished first; a fallen world is sealed with the god as they are now, even
      // on "Exit without saving" (the god's growth always goes on with them: fate.js)
      if (fate && typeof fate.settle === 'function') await fate.settle();
      else { const ending = fate && fate.pending ? fate.pending() : null; if (ending) await ending; }
      if (save) await menus.autosave(true);
      if (game.mode === 'play') game.exitToMenu();
      return true;
    } finally { leaving = false; }
  };
}

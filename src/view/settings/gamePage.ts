import type { GameData } from '../../data';
import type { Page } from './deck';
import { PAGE_ICONS } from './icons';
import { find, sheet, Switch } from './rows';
import type { SettingsHooks, SettingsSaved } from './settings';

/** How the game itself is: what's heard, how quick a look round is, and what stays on the screen. */
export function gamePage(data: GameData, saved: SettingsSaved, hooks: SettingsHooks): Page {
  const { min, max } = data.controls.sensitivity;
  const el = sheet(
    'game',
    `<div class="opts"><label class="opt speed"><span><b>Look speed</b><small>How far a swipe, the mouse or a stick turns you</small></span><output></output><input type="range" aria-label="Look speed" min="${min}" max="${max}" step="0.05" value="${saved.sensitivity}" /></label></div>`,
  );
  const speed = find(el, 'input') as HTMLInputElement;
  const says = find(el, 'output');
  const show = (): void => {
    says.textContent = `${Number(speed.value).toFixed(2)}x`;
    speed.style.setProperty('--on', String((Number(speed.value) - min) / (max - min)));
  };
  show();
  speed.addEventListener('input', () => {
    saved.sensitivity = Number(speed.value);
    show();
    hooks.sensitivity(saved.sensitivity);
    hooks.save();
  });
  find(el, '.opts').append(
    new Switch('Sound', 'The shovel, the wind and everything else', !saved.muted, (on) => {
      saved.muted = !on;
      hooks.muted(saved.muted);
      hooks.save();
    }).el,
    new Switch('Little clipboard', 'Stays at the side while you work', saved.mini, (on) => {
      saved.mini = on;
      hooks.mini(on);
      hooks.save();
    }).el,
  );
  // Only for where there's an Arcade to play with it all in.
  if (data.editions[import.meta.env.VITE_EDITION].arcade)
    find(el, '.opts').append(
      new Switch(
        'Unlock everything',
        'Arcade gets what you\u2019d have to buy in Career first: firecrackers',
        saved.unlocked,
        (on) => {
          saved.unlocked = on;
          hooks.unlock(on);
          hooks.save();
        },
      ).el,
    );
  return { id: 'game', name: 'Game', icon: PAGE_ICONS.game, el };
}

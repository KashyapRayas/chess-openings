import type { Skin } from './storage';

export const SKINS: Record<Skin, { name: string; blurb: string; board: string; themeColor: string }> = {
  classic: { name: 'Classic', blurb: 'Dark, chess.com-style', board: 'green', themeColor: '#262421' },
  studio: { name: 'Studio', blurb: 'Light mint grid, from kashyaprayas.com', board: 'mint', themeColor: '#c2e9e7' },
};

let loraLoaded = false;

/** Put the skin on <html> so styles can switch; Studio also pulls in Lora for its serif accents. */
export function applySkin(skin: Skin) {
  const s = SKINS[skin] ? skin : 'classic';
  document.documentElement.dataset.skin = s;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SKINS[s].themeColor);
  if (s === 'studio' && !loraLoaded) {
    loraLoaded = true;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500..700;1,500..700&display=swap';
    document.head.appendChild(l);
  }
}

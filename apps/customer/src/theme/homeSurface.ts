import type { PromoBannerAction } from '../constants/homeRedesign';

type Stops = readonly [string, string, string, string, string, string, string];
type Scheme = Record<PromoBannerAction, Stops>;
export const homeSurfaces: { light: Scheme; dark: Scheme } = {
  light: {
    nearby: ['#321912', '#542D20', '#89543A', '#BE8863', '#EAD0B5', '#F5E9DA', '#FAF8F4'],
    fastest: ['#3B2014', '#5F321B', '#A96834', '#D69856', '#F2D7B0', '#F8EBD6', '#FAF8F4'],
    beauty: ['#402321', '#5E312C', '#A76960', '#D29384', '#F4D9D2', '#FAEBE4', '#FAF8F4'],
    appointments: ['#382126', '#532F36', '#846079', '#B08FA9', '#E9D9EF', '#F4EAF3', '#FAF8F4'],
    stylists: ['#30251B', '#4E3821', '#78704F', '#AAA778', '#E1E6D5', '#F0F1E5', '#FAF8F4'],
    wallet: ['#392013', '#613620', '#AB773A', '#D6A557', '#F6E2B8', '#FAEFD8', '#FAF8F4']
  },
  dark: {
    nearby: ['#301811', '#49271B', '#392219', '#291C17', '#211815', '#191412', '#100E0D'],
    fastest: ['#341C11', '#512B17', '#452714', '#352216', '#271B13', '#1B1510', '#100E0D'],
    beauty: ['#361D19', '#512A26', '#462526', '#362020', '#29181A', '#1C1314', '#100E0D'],
    appointments: ['#31191B', '#45252B', '#402433', '#32202C', '#241923', '#1B1419', '#100E0D'],
    stylists: ['#2E2017', '#40321E', '#343220', '#28271C', '#1E2019', '#161713', '#100E0D'],
    wallet: ['#331B0E', '#50301A', '#473017', '#392619', '#291F13', '#1D160E', '#100E0D']
  }
};
export function homeGradient(
  mode: 'light' | 'dark',
  action: PromoBannerAction,
  headerHeight: number,
  surfaceHeight: number
) {
  // Keep the lighter middle behind the category strip as text and safe areas grow.
  const anchor = Math.max(
    25,
    Math.min(52, Math.round((headerHeight / Math.max(1, surfaceHeight)) * 100))
  );
  const mid = (stop: number) => Math.round(anchor + ((stop - 32) * (100 - anchor)) / 68);
  const positions = [
    0,
    Math.round((anchor * 15) / 32),
    anchor,
    mid(50),
    mid(mode === 'dark' ? 70 : 68),
    mid(85),
    100
  ];
  return (
    'linear-gradient(180deg, ' +
    homeSurfaces[mode][action].map((color, i) => color + ' ' + positions[i] + '%').join(', ') +
    ')'
  );
}

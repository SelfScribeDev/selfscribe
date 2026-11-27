/**
 * `selfscribe/tutorials`: short animated tutorials, shared by the app's Home and the website's
 * front page. The format (a tutorial, its steps and their actions), the scripts, and a
 * DOM-free player that types them into any text surface. Each host draws its own captions and
 * controls from the player's state.
 */

export {
  TutorialPlayer,
  HANDED_CAPTION,
  DONE_CAPTION,
  actionsOf,
  applyAction,
  charDelay,
  diff,
  duration,
  durationLabel,
  placeCaption,
  readTime,
  resolveAction,
  textAt,
} from './player.js';
export type { Draw, Phase, Placement, PlayerOptions, PlayerState, Rect, Surface, Target, Tutorial, TutorialAction, TutorialStep } from './player.js';
export { TUTORIALS, tutorial } from './scripts.js';
export { toggleTask } from './tasks.js';

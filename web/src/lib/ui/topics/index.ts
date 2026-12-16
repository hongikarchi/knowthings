/* index.ts: every UI topic, registered with UI.topic in the order the catalogue lists them. A topic is one <id>.ts
   (its items: names, properties, samples, and the parts that make the samples work) and one <id>.css (the look).
   behaviours.ts comes first: the topics add their parts to it when they load. */
import { UI, type Topic } from '../ui';
import '../behaviours';
import { basics } from './basics';
import { buttonStates } from './button-states';
import { form } from './form';
import { search } from './search';
import { date } from './date';
import { feedback } from './feedback';
import { loading } from './loading';
import { indicators } from './indicators';
import { emptyTopic } from './empty';
import { completion } from './completion';
import { navigation } from './navigation';
import { menuIcons } from './menu-icons';
import { listViews } from './list-views';
import { rating } from './rating';
import { share } from './share';
import { content } from './content';
import { code } from './code';
import { layout } from './layout';
import { webNav } from './web-nav';
import { webHero } from './web-hero';
import { onboarding } from './onboarding';
import { login } from './login';
import { checkout } from './checkout';
import { ai } from './ai';
import { gestures } from './gestures';
import { motion } from './motion';
import { transitions } from './transitions';
import { typeStyles } from './type-styles';
import { typeMotion } from './type-motion';
import { scrollEffects } from './scroll-effects';
import { designStyles } from './design-styles';
import { darkPatterns } from './dark-patterns';
import { psychology } from './psychology';

export const topics: Topic[] = [
  basics,
  buttonStates,
  form,
  search,
  date,
  feedback,
  loading,
  indicators,
  emptyTopic,
  completion,
  navigation,
  menuIcons,
  listViews,
  rating,
  share,
  content,
  code,
  layout,
  webNav,
  webHero,
  onboarding,
  login,
  checkout,
  ai,
  gestures,
  motion,
  transitions,
  typeStyles,
  typeMotion,
  scrollEffects,
  designStyles,
  darkPatterns,
  psychology,
];

topics.forEach((t) => UI.topic(t));

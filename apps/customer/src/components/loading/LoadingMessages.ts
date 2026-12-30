/**
 * Contextual English & Tamil loading messages for Trimmly Customer App.
 */
import type { Language } from '@quickcut/shared';
import type { LoadingContextKey } from './LoadingAnimationRegistry';

interface LocalizedPair {
  en: string;
  ta: string;
}

export const LOADING_MESSAGES: Record<LoadingContextKey, readonly LocalizedPair[]> = {
  startup: [
    { en: 'Welcome to Trimmly', ta: 'டிரிம்லிக்கு வரவேற்கிறோம்' },
    { en: 'Your style. Your time.', ta: 'உங்கள் ஸ்டைல். உங்கள் நேரம்.' },
    { en: 'Getting things ready...', ta: 'தயாராகிக் கொண்டிருக்கிறது...' }
  ],
  location: [
    { en: 'Finding your location...', ta: 'உங்கள் இருப்பிடம் கண்டறியப்படுகிறது...' },
    { en: 'Discovering nearby salons...', ta: 'அருகிலுள்ள சலூன்கள் தேடப்படுகின்றன...' }
  ],
  salon_discovery: [
    { en: 'Finding salons near you...', ta: 'உங்களுக்கு அருகிலுள்ள சலூன்கள் தேடப்படுகின்றன...' },
    { en: 'Getting the latest availability...', ta: 'சமீபத்திய கிடைக்கும் நிலை பெறப்படுகிறது...' },
    { en: 'Exploring your options...', ta: 'சிறந்த விருப்பங்கள் தேடப்படுகின்றன...' }
  ],
  salon_detail: [
    { en: 'Loading salon details...', ta: 'சலூன் விவரங்கள் ஏற்றப்படுகின்றன...' },
    { en: 'Getting available services...', ta: 'சேவைகள் ஏற்றப்படுகின்றன...' }
  ],
  queue: [
    { en: 'Checking your queue position...', ta: 'உங்கள் வரிசை நிலை சரிபார்க்கப்படுகிறது...' },
    { en: 'Getting the latest waiting time...', ta: 'சமீபத்திய காத்திருப்பு நேரம் பெறப்படுகிறது...' }
  ],
  appointments: [
    { en: 'Finding available time slots...', ta: 'கிடைக்கும் நேரங்கள் தேடப்படுகின்றன...' },
    { en: 'Confirming your appointment...', ta: 'உங்கள் முன்பதிவு உறுதிப்படுத்தப்படுகிறது...' }
  ],
  wallet: [
    { en: 'Loading your wallet...', ta: 'உங்கள் வாலட் ஏற்றப்படுகிறது...' },
    { en: 'Checking your balance...', ta: 'உங்கள் இருப்பு சரிபார்க்கப்படுகிறது...' }
  ],
  payment: [
    { en: 'Processing your payment...', ta: 'உங்கள் கட்டணம் செயலாக்கப்படுகிறது...' },
    { en: 'Verifying your payment...', ta: 'உங்கள் கட்டணம் சரிபார்க்கப்படுகிறது...' }
  ],
  reviews: [
    { en: 'Loading customer reviews...', ta: 'வாடிக்கையாளர் மதிப்புரைகள் ஏற்றப்படுகின்றன...' }
  ],
  auth: [
    { en: 'Signing you in...', ta: 'உள்நுழைகிறது...' },
    { en: 'Verifying your account...', ta: 'உங்கள் கணக்கு சரிபார்க்கப்படுகிறது...' }
  ],
  profile: [
    { en: 'Saving your profile...', ta: 'உங்கள் சுயவிவரம் சேமிக்கப்படுகிறது...' },
    { en: 'Loading your profile...', ta: 'உங்கள் சுயவிவரம் ஏற்றப்படுகிறது...' }
  ],
  content: [
    { en: 'Loading content...', ta: 'உள்ளடக்கம் ஏற்றப்படுகிறது...' }
  ],
  button: [
    { en: 'Please wait...', ta: 'தயவுசெய்து காத்திருக்கவும்...' }
  ],
  determinate: [
    { en: 'In progress...', ta: 'செயல்பாட்டில் உள்ளது...' }
  ],
  general: [
    { en: 'Just a moment...', ta: 'சற்றுப் பொறுக்கவும்...' },
    { en: 'Getting things ready...', ta: 'தயாராகிக் கொண்டிருக்கிறது...' }
  ]
};

const messageCursors: Partial<Record<LoadingContextKey, number>> = {};

export function getContextualLoadingMessage(
  context: LoadingContextKey,
  language: Language = 'en'
): string {
  const bank = LOADING_MESSAGES[context] ?? LOADING_MESSAGES.general;
  const cursor = messageCursors[context] ?? 0;
  const entry = bank[cursor % bank.length];
  messageCursors[context] = (cursor + 1) % bank.length;
  return language === 'ta' ? entry.ta : entry.en;
}

export function getSlowLoadingHint(language: Language = 'en'): string {
  return language === 'ta'
    ? 'இதற்கு வழக்கத்தை விட அதிக நேரம் எடுக்கிறது. தயவுசெய்து காத்திருக்கவும் அல்லது மீண்டும் முயற்சிக்கவும்.'
    : 'This is taking longer than usual. Please check your connection or retry.';
}

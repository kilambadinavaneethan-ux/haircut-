import type { LegalDocType } from '../../../packages/shared/src/utils/compliance';
export const policies: Record<string, LegalDocType> = {
  '/privacy-policy': 'privacy_policy',
  '/terms': 'terms_conditions',
  '/refund-policy': 'cancellation_refund_policy',
  '/wallet-policy': 'wallet_policy',
  '/cookie-policy': 'cookie_policy'
};
export const routes: Record<string, [string, string]> = {
  '/': [
    'Your Style. Your Time.',
    'Discover nearby salons, book appointments and join live queues without unnecessary waiting.'
  ],
  '/account': ['Customer account', 'Access your Trimmly customer account.'],
  '/about': [
    'About Trimmly',
    'Learn how Trimmly connects customers and salon teams around one shared schedule.'
  ],
  '/contact': ['Contact Trimmly', 'Ask about salon bookings, payments, refunds or privacy.'],
  '/partner': [
    'Partner with Trimmly',
    'Explore live queues, appointments, staff management and business tools for your salon.'
  ],
  '/help': [
    'Help centre',
    'Get answers about booking, checking in, cancellations, payments and salon partnerships.'
  ],
  '/privacy-policy': [
    'Privacy policy',
    'Read the current policy on how Trimmly handles personal information.'
  ],
  '/terms': ['Terms and conditions', 'Review the published terms for using Trimmly.'],
  '/refund-policy': [
    'Cancellations and refunds',
    'Check the current cancellation and refund policy before booking.'
  ],
  '/wallet-policy': [
    'Wallet policy',
    'Read the published terms for Trimmly Wallet, Cash and Credits.'
  ],
  '/cookie-policy': [
    'Cookie policy',
    'Find information about cookies and browser storage on Trimmly.'
  ],
  '/delete-account': [
    'Delete your account',
    'Find the account deletion process in the Trimmly customer app.'
  ],
  '/404': ['Page not found', 'Return to the Trimmly homepage or find help.']
};
export function resolvePath(path: string) {
  const key = path.replace(/\/index\.html$/, '').replace(/\/+$/, '') || '/';
  return Object.hasOwn(routes, key) ? key : '/404';
}
export const faq = [
  [
    'How do I book an appointment?',
    'In the customer app, choose a salon and service. Select a stylist if available, pick an open time and review the price before confirming.'
  ],
  [
    'How does the live queue work?',
    'Join a participating salon’s queue from the app. My Queue shows your position and estimated wait. The estimate can change as services finish.'
  ],
  [
    'What do I pay at the salon?',
    'Your booking summary separates any booking fee from the service amount due at the salon. Check it before you confirm.'
  ],
  [
    'Can I cancel a visit?',
    'Open My Appointments or My Queue in the app. Check the available cancellation options and any terms shown before proceeding.'
  ],
  [
    'How do I check a refund?',
    'Check Payment History for the transaction status. For help, choose Refund support on the contact page. Never send a PIN or one-time code.'
  ],
  [
    'Where is my wallet balance?',
    'Open Profile, then View Wallet. Tap the eye icon to show your balance, cash and promotional credits. Eligible payment options appear at checkout.'
  ],
  [
    'How can my salon join?',
    'Use Partner With Us to see how the system works and enquire about bringing your team onto Trimmly.'
  ]
];

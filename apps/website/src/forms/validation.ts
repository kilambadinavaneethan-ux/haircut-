import {
  ACTIVE_SUPPORT_EMAIL,
  CONTACT_EMAIL
} from '../../../../packages/shared/src/constants/brand';

export function enquiryRecipient(category: string) {
  return category === 'general' || category === 'partnership'
    ? CONTACT_EMAIL
    : ACTIVE_SUPPORT_EMAIL;
}

export const categories = {
  general: 'General enquiry',
  booking: 'Booking support',
  payment: 'Payment support',
  refund: 'Refund support',
  privacy: 'Privacy enquiry',
  partnership: 'Salon partnership'
};
export type RequestData = {
  name: string;
  contactMethod: string;
  contact: string;
  category: string;
  message: string;
  salonName?: string;
  consent: boolean;
  website: string;
};
export function validate(data: RequestData) {
  const errors: Record<string, string> = {};
  if (!Object.hasOwn(categories, data.category)) errors.category = 'Choose an enquiry type.';
  if (data.name.trim().length < 2 || data.name.length > 80)
    errors.name = 'Enter a name of 2 to 80 characters.';
  if (
    data.category === 'partnership' &&
    (!data.salonName || data.salonName.trim().length < 2 || data.salonName.length > 120)
  )
    errors.salonName = 'Enter your salon name.';
  if (data.contactMethod === 'email') {
    if (
      data.contact.length > 254 ||
      !/^\S+@[^\s@]+\.[^\s@]+$/.test(data.contact) ||
      data.contact.split('@').length !== 2
    )
      errors.contact = 'Enter a valid email address.';
  } else if (
    data.contactMethod !== 'phone' ||
    !/^\+?[0-9 ()-]+$/.test(data.contact) ||
    !/^\d{8,15}$/.test(data.contact.replace(/\D/g, ''))
  )
    errors.contact = 'Enter a phone number with 8 to 15 digits.';
  if (data.message.trim().length < 10 || data.message.length > 2000)
    errors.message = 'Write 10 to 2,000 characters.';
  if (!data.consent) errors.consent = 'Confirm we may respond using your chosen contact method.';
  return errors;
}
export async function submit(
  url: string,
  data: RequestData,
  turnstileToken: string,
  signal: AbortSignal
) {
  const r = await fetch(url + '/functions/v1/website-enquiry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    body: JSON.stringify({ ...data, turnstileToken }),
    signal
  });
  if (r.status === 429) throw Error('rate');
  if (r.status !== 201) throw Error('failed');
  const body = await r.json();
  if (
    body?.accepted !== true ||
    typeof body.reference !== 'string' ||
    !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(body.reference)
  )
    throw Error('failed');
  return body.reference as string;
}

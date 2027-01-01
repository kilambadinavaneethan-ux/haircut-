import { useEffect, useRef, useState } from 'react';
import { loadPolicy } from '../pages/Policy';
import { categories, enquiryRecipient, submit, validate } from './validation';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, config: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}
function Challenge({ onToken, onFail }: { onToken: (s: string) => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | undefined;
    function mount() {
      if (!box.current || !window.turnstile) {
        onFail();
        return;
      }
      id = window.turnstile.render(box.current, {
        sitekey: __SITE__.siteKey,
        action: 'website_enquiry',
        size: 'flexible',
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': onFail
      });
    }
    const script = document.createElement('script');
    if (window.turnstile) mount();
    else {
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload = mount;
      script.onerror = onFail;
      document.head.append(script);
    }
    return () => {
      if (id) window.turnstile?.remove(id);
      script.onload = null;
      script.onerror = null;
      script.remove();
    };
  }, []);
  return <div className="challenge" ref={box} />;
}
export function Enquiry({ partner = false }: { partner?: boolean }) {
  // Never fall back to email when the server's policy or verification check fails.
  const gmail = !partner && !__SITE__.enabled;
  const [category, setCategory] = useState(partner ? 'partnership' : 'general');
  const recipient = enquiryRecipient(category);
  const [method, setMethod] = useState('email');
  const [enabled, setEnabled] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [token, setToken] = useState('');
  const [attempt, restart] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [reference, setReference] = useState('');
  const [ready, setReady] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    setReady(true);
    if (!__SITE__.enabled) return;
    const c = new AbortController();
    loadPolicy('privacy_policy', c.signal)
      .then(p => setEnabled(!!p))
      .catch(() => setEnabled(false));
    return () => c.abort();
  }, []);
  function props(name: string) {
    return {
      name,
      'aria-invalid': !!errors[name],
      'aria-describedby': errors[name] ? name + '-error' : undefined
    };
  }
  function error(name: string) {
    return (
      errors[name] && (
        <span className="error" id={name + '-error'}>
          {errors[name]}
        </span>
      )
    );
  }
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = (k: string) => String(fields.get(k) || '').trim();
    const data = {
      name: value('name'),
      category,
      contactMethod: method,
      contact: value('contact'),
      message: value('message'),
      consent: fields.has('consent'),
      website: value('website'),
      ...(category === 'partnership' ? { salonName: value('salonName') } : {})
    };
    const issues = validate(data);
    setErrors(issues);
    if (Object.keys(issues).length) {
      setNotice('Check the highlighted fields.');
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      );
      return;
    }
    if (gmail && !data.website) {
      const topic = categories[category as keyof typeof categories];
      const body = [
        'Hello Trimmly,',
        '',
        data.message,
        '',
        'Name: ' + data.name,
        ...(data.salonName ? ['Salon: ' + data.salonName] : []),
        'Preferred reply: ' + (method === 'email' ? 'Email' : 'Phone'),
        'Contact: ' + data.contact
      ].join('\n');
      const query = new URLSearchParams({
        view: 'cm',
        fs: '1',
        to: recipient,
        su: 'Trimmly — ' + topic,
        body
      });
      window.open('https://mail.google.com/mail/?' + query, '_blank', 'noopener,noreferrer');
      setNotice(
        'Review your draft and click Send in Gmail. If Gmail did not open, allow pop-ups and try again or email ' +
          recipient +
          '.'
      );
      return;
    }
    if (!enabled || data.website) {
      setNotice('Nothing was sent. Online enquiries are currently unavailable.');
      return;
    }
    if (!token) {
      setNotice('Complete the verification check before sending.');
      return;
    }
    busy.current = true;
    setSending(true);
    setNotice('');
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 18000);
    try {
      setReference(await submit(__SITE__.url, data, token, c.signal));
    } catch (e) {
      setNotice(
        e instanceof Error && e.message === 'rate'
          ? 'Too many enquiries. Please try again later.'
          : 'We could not confirm receipt. Please check your connection and try again later.'
      );
      setToken('');
      restart(n => n + 1);
    } finally {
      clearTimeout(timer);
      setSending(false);
      busy.current = false;
    }
  }
  return (
    <section className="wrap split section enquiry" id="enquire">
      <div>
        <div className="kicker">{partner ? 'For salons' : 'Customer care'}</div>
        <h2>{partner ? 'Tell us about your salon.' : 'How can we help?'}</h2>
        {gmail && (
          <p>
            Submit opens Gmail with your details and message addressed to {recipient}. Review the
            draft and click Send in Gmail.
          </p>
        )}
        {!gmail && !enabled && (
          <p className="offline">
            Online enquiries are currently unavailable. Email{' '}
            <a className="under" href={'mailto:' + recipient}>
              {recipient}
            </a>
            .
          </p>
        )}
        <p>Never include passwords, one-time codes, card numbers or payment PINs.</p>
        {category === 'privacy' && (
          <p>
            For a verified data or deletion request use the{' '}
            <a className="under" href="/delete-account">
              in-app privacy workflow
            </a>
            . This form is for questions only.
          </p>
        )}
      </div>
      {reference ? (
        <div role="status">
          <h3>Enquiry received</h3>
          <p>Keep your reference for follow-up.</p>
          <code>{reference}</code>
        </div>
      ) : (
        <form className="contact" method="post" noValidate onSubmit={send}>
          <fieldset disabled={!ready || sending}>
            {!partner && (
              <label>
                Enquiry type
                <select
                  {...props('category')}
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                >
                  {Object.entries(categories).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {error('category')}
              </label>
            )}
            <label>
              Your name
              <input {...props('name')} autoComplete="name" required maxLength={80} />
              {error('name')}
            </label>
            {category === 'partnership' && (
              <label>
                Salon name
                <input
                  {...props('salonName')}
                  required
                  autoComplete="organization"
                  maxLength={120}
                />
                {error('salonName')}
              </label>
            )}
            <label>
              Preferred reply
              <select name="contactMethod" value={method} onChange={e => setMethod(e.target.value)}>
                <option value="email">Email</option>
                <option value="phone">Phone</option>
              </select>
            </label>
            <label>
              {method === 'email' ? 'Email address' : 'Phone number'}
              <input
                key={method}
                {...props('contact')}
                type={method === 'email' ? 'email' : 'tel'}
                autoComplete={method === 'email' ? 'email' : 'tel'}
                required
                maxLength={method === 'email' ? 254 : 30}
              />
              {error('contact')}
            </label>
            <label>
              Message
              <textarea
                {...props('message')}
                required
                maxLength={2000}
                rows={4}
                placeholder="How can we help? (10 characters minimum)"
              />
              {error('message')}
            </label>
            <input
              className="trap"
              name="website"
              aria-hidden="true"
              tabIndex={-1}
              autoComplete="off"
            />
            <label className="consent">
              <input type="checkbox" {...props('consent')} required />I agree to be contacted about
              this enquiry.
            </label>
            {error('consent')}
            <p className="note">
              <a href="/privacy-policy" className="under">
                Privacy policy
              </a>
            </p>
            {enabled && (
              <Challenge
                key={attempt}
                onToken={setToken}
                onFail={() => {
                  setToken('');
                  setNotice('Verification unavailable. Please reload this page to try again.');
                }}
              />
            )}
            <button className="btn" type="submit">
              {gmail
                ? 'Submit'
                : sending
                  ? 'Sending…'
                  : enabled
                    ? 'Send enquiry →'
                    : 'Check form only'}
            </button>
          </fieldset>
          <div role="alert">{notice}</div>
        </form>
      )}
    </section>
  );
}

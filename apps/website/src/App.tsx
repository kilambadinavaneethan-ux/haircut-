import { ACTIVE_SUPPORT_EMAIL, CONTACT_EMAIL } from '../../../packages/shared/src/constants/brand';
import { Account } from './pages/Account';
import { useRef } from 'react';
import { Download, Footer, Header } from './components/Chrome';
import { Home, Owners, Questions } from './pages/Home';
import { PolicyPage } from './pages/Policy';
import { Enquiry } from './forms/Enquiry';
import { routes, policies } from './routes';

function Business() {
  const b = __SITE__.business;
  const fields = [
    ['Registered name', b.legalEntityName],
    ['Address', b.businessAddress],
    ['Registration', b.registrationDetails],

    ['Phone', b.supportPhone],
    ['Grievance officer', b.grievanceOfficerName],
    ['Grievance email', b.grievanceOfficerEmail],
    ['Grievance phone', b.grievanceOfficerPhone]
  ].filter(([, value]) => value);
  return (
    <section className="wrap section">
      <h2>{b.brandName}</h2>
      <p>
        General enquiries ·{' '}
        <a className="under" href={'mailto:' + CONTACT_EMAIL}>
          {CONTACT_EMAIL}
        </a>
      </p>
      <p>
        Customer support ·{' '}
        <a className="under" href={'mailto:' + ACTIVE_SUPPORT_EMAIL}>
          {ACTIVE_SUPPORT_EMAIL}
        </a>
      </p>
      {fields.map(([k, v]) => (
        <p key={k}>
          <b>{k}</b> · {v}
        </p>
      ))}
    </section>
  );
}
function Page({ path }: { path: string }) {
  const [title, description] = routes[path];
  return (
    <>
      <div className="intro">
        <div className="wrap">
          <a href="/">Trimmly</a> / <h1>{title}</h1>
          {!policies[path] && <p>{description}</p>}
        </div>
      </div>
      {path === '/account' && <Account />}
      {policies[path] && <PolicyPage type={policies[path]} />}
      {path === '/about' && (
        <>
          <section className="wrap split section">
            <div>
              <h2>Time for a trim?</h2>
              <p>
                It’s hard to plan a quick visit when you can’t see the line. A stylist juggling
                walk-ins, phone calls and appointments faces the same uncertainty.
              </p>
              <h3>Our mission</h3>
              <p>
                Give customers a clear view of their wait and salon teams a single place to
                coordinate the day.
              </p>
              <h3>Our vision</h3>
              <p>
                Make a visit to a neighbourhood salon easy to plan, whether it’s a quick trim or a
                special occasion.
              </p>
              <a href="/#demo" className="under">
                Try the demo →
              </a>
            </div>
            <div className="portrait">
              <img
                loading="lazy"
                src="/images/barber.webp"
                alt="A barber cutting a customer’s hair"
              />
            </div>
          </section>
          <Business />
        </>
      )}
      {path === '/partner' && (
        <>
          <Owners />
          <section className="band" id="login">
            <div className="wrap section">
              <h2>Already a partner?</h2>
              <p>
                Use the Trimmly Owner app to manage your salon.{' '}
                <a className="under" href="/contact">
                  Get help signing in
                </a>
              </p>
            </div>
          </section>
          <Enquiry partner />
        </>
      )}
      {path === '/contact' && (
        <>
          <Enquiry />
          <Business />
        </>
      )}
      {path === '/help' && <Questions />}
      {path === '/delete-account' && (
        <article className="wrap narrow section">
          <h2>Request deletion</h2>
          <ol>
            <li>Sign in to the Trimmly customer app.</li>
            <li>Open Profile and choose Privacy &amp; Legal.</li>
            <li>Select Delete My Account. Read the details and follow the confirmation steps.</li>
          </ol>
          <p>
            For help, choose Contact Support &amp; Grievance in Privacy &amp; Legal. Sending a
            website enquiry does not delete your account.
          </p>
          <a className="under" href="/contact">
            Contact support →
          </a>
        </article>
      )}
      {path === '/404' && (
        <div className="wrap section">
          <a className="btn" href="/">
            Return home →
          </a>
        </div>
      )}
    </>
  );
}
export function App({ path }: { path: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const download = () => dialog.current?.showModal();
  return (
    <div id="top">
      <Header path={path} download={download} />
      <main id="main" tabIndex={-1}>
        {path === '/' ? <Home download={download} /> : <Page path={path} />}
      </main>
      <Footer />
      <Download dialog={dialog} />
    </div>
  );
}

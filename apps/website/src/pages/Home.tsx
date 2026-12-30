import { Demo, Ticket } from '../components/Demo';
import { faq, routes } from '../routes';

const steps = [
  ['Find a salon', 'Explore nearby salons and save your favourites.'],
  ['Pick a stylist', 'Compare services, prices and stylists.'],
  ['Queue or book', 'Join the line or choose an available slot.'],
  ['Track your wait', 'See how many people are ahead of you.'],
  ['Check in', 'Show your QR code on arrival and enjoy your visit.']
];
export function Questions() {
  return (
    <section className="wrap section questions" id="faq">
      <div>
        <div className="kicker">FAQs</div>
        <h2>Common questions</h2>
        <a className="under" href="/contact">
          Contact support →
        </a>
      </div>
      <div>
        {faq.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
export function Owners() {
  return (
    <section className="wrap split feature" id="salons">
      <div className="portrait">
        <img loading="lazy" src="/images/stylist.webp" alt="Stylist holding a comb at a salon" />
      </div>
      <div>
        <div className="kicker">For salon owners</div>
        <h2>
          More time <em>behind the chair.</em>
        </h2>
        <p>
          Keep appointments and walk-ins on one schedule. See who’s next and give each stylist a
          clear view of their day.
        </p>
        <ul>
          <li>Manage services, live queues and appointments</li>
          <li>Assign staff and track attendance</li>
          <li>Review analytics, earnings and settlements</li>
        </ul>
        <a className="btn" href="/partner#enquire">
          Partner With Us ↗
        </a>
      </div>
    </section>
  );
}
export function Home({ download }: { download: () => void }) {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="copy">
            <div className="kicker">Salon booking &amp; live queues</div>
            <h1>
              Your Style.
              <br />
              <em>Your Time.</em>
            </h1>
            <p>{routes['/'][1]}</p>
            <div className="actions">
              <button className="btn" onClick={download}>
                Download App <span aria-hidden="true">↓</span>
              </button>
              <a className="btn outline" href="/partner">
                Partner With Us <span aria-hidden="true">↗</span>
              </a>
            </div>
            {!__SITE__.android && !__SITE__.ios && <small>Coming soon on Android and iOS</small>}
          </div>
          <div className="visual">
            <img
              fetchPriority="high"
              src="/images/hero.webp"
              alt="A barber combing a customer’s hair"
            />
            <a href="#demo" aria-label="Try the interactive queue demo">
              <Ticket ahead={2} />
            </a>
          </div>
        </div>
      </section>
      <section id="how" className="wrap section">
        <div className="kicker">How it works</div>
        <div className="row">
          <h2>From search to salon</h2>
          <a href="#demo" className="under">
            Try the booking demo →
          </a>
        </div>
        <ol className="steps">
          {steps.map(([title, p], i) => (
            <li key={title}>
              <b>
                <i>0{i + 1}</i>
                {title}
              </b>
              <p>{p}</p>
            </li>
          ))}
        </ol>
      </section>
      <Demo />
      <section className="wrap split feature" id="customers">
        <div>
          <div className="kicker">For customers</div>
          <h2>
            Make room for <em>your day.</em>
          </h2>
          <p>Find a favourite stylist, check the wait and plan your visit before you leave home.</p>
          <ul>
            <li>Discover nearby salons with reviews and ratings</li>
            <li>Book ahead or track the live queue and check in by QR</li>
            <li>See your wallet, rewards and payment history</li>
          </ul>
          <button className="btn" onClick={download}>
            Get the App ↓
          </button>
        </div>
        <div className="pair">
          <img loading="lazy" src="/images/layer.webp" alt="Customer with a layered haircut" />
          <img loading="lazy" src="/images/curly.webp" alt="Customer with styled curls" />
        </div>
      </section>
      <Owners />
      <section className="story">
        <div className="wrap">
          <div className="kicker">About Trimmly</div>
          <h2>
            A great haircut shouldn’t <br />
            take up <em>your whole afternoon.</em>
          </h2>
          <a className="under" href="/about">
            Read our story →
          </a>
        </div>
      </section>
      <Questions />
    </>
  );
}

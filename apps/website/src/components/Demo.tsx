import { useState } from 'react';
export function Ticket({ ahead }: { ahead: number }) {
  return (
    <div className="ticket">
      <div className="row">
        <b>Live queue · Demo data</b>
        <span key={ahead} className="pill">
          {ahead ? ahead + ' ahead' : 'Your turn'}
        </span>
      </div>
      <div className="row">
        <strong>Ticket 24</strong>
        <span>{ahead ? '~' + ahead * 6 + ' min wait' : 'Ready now'}</span>
      </div>
      <div className="track">
        <i className={'progress' + ahead} />
      </div>
    </div>
  );
}
export function Demo() {
  const [mode, setMode] = useState('queue');
  const [ahead, setAhead] = useState(2);
  const [booked, setBooked] = useState(false);
  const [service, setService] = useState('Haircut');
  const [stylist, setStylist] = useState('Anjali');
  const [slot, setSlot] = useState('10:30 am');
  return (
    <section className="band" id="demo">
      <div className="wrap split">
        <div>
          <div className="kicker">Interactive preview</div>
          <h2>
            Going now <br />
            <em>or later?</em>
          </h2>
          <p>See how your wait changes as the line moves, or choose a time that suits you.</p>
          <div className="toggle" role="group" aria-label="Demo type">
            <button aria-pressed={mode === 'queue'} onClick={() => setMode('queue')}>
              Join a queue
            </button>
            <button aria-pressed={mode === 'booking'} onClick={() => setMode('booking')}>
              Book ahead
            </button>
          </div>
          <p className="note">Demo data only. No booking or payment will be made.</p>
        </div>
        <div className="stage">
          <img className="stagephoto" src="/images/salon.webp" alt="" loading="lazy" />
          <div className="phone">
            <span className="speaker" />
            <small>TRIMMLY &nbsp; / &nbsp; DEMO</small>
            {mode === 'queue' ? (
              <>
                <h3>My queue</h3>
                <div aria-live="polite" aria-atomic="true">
                  <Ticket ahead={ahead} />
                </div>
                <p>
                  {ahead
                    ? 'Tap below to finish a sample visit and advance the queue.'
                    : 'Your stylist is ready. Show your check-in code at the salon.'}
                </p>
                <button className="btn" onClick={() => setAhead(ahead ? ahead - 1 : 2)}>
                  {ahead ? 'Advance queue →' : 'Restart demo ↻'}
                </button>
              </>
            ) : booked ? (
              <div role="status">
                <h3>Demo appointment</h3>
                <p>
                  {service} with {stylist}
                  <br />
                  Saturday · {slot}
                </p>
                <p>Preview only. No slot was reserved.</p>
                <button className="btn" onClick={() => setBooked(false)}>
                  Change selection
                </button>
              </div>
            ) : (
              <>
                <h3>Book a visit</h3>
                <label>
                  Service
                  <select value={service} onChange={e => setService(e.target.value)}>
                    <option>Haircut</option>
                    <option>Hair styling</option>
                  </select>
                </label>
                <label>
                  Stylist
                  <select value={stylist} onChange={e => setStylist(e.target.value)}>
                    <option>Anjali</option>
                    <option>Karthik</option>
                  </select>
                </label>
                <label>
                  Saturday
                  <select value={slot} onChange={e => setSlot(e.target.value)}>
                    <option>10:30 am</option>
                    <option>12:00 pm</option>
                    <option>3:30 pm</option>
                  </select>
                </label>
                <button className="btn" onClick={() => setBooked(true)}>
                  Preview appointment
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

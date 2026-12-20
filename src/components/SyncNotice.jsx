import React, { useEffect, useRef, useState } from 'react';
import './SyncNotice.css';

const notices = {
  off: ['Cloud sync is off', 'New changes stay on this device.'],
  payment_required: ['Cloud sync paused', 'A subscription is required. New changes stay on this device.'],
  unavailable: ['Cloud sync needs attention', 'LastDB could not verify billing. It will retry automatically.'],
  payment_failed: ['Payment failed. Cloud sync paused.', 'New changes are saved locally only.'],
};

function Deadline({ ms }) {
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 8.64e15) {
    return <> Cloud copies may be deleted after 30 days of continuous nonpayment.</>;
  }
  const date = new Date(ms);
  return (
    <> Cloud copies may be deleted for nonpayment starting{' '}
      <time dateTime={date.toISOString()}>
        {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' })}
      </time>.
    </>
  );
}

// Browser can explain owner actions. It cannot run an owner command or use
// any account URL, command, or executable supplied by the node.
function Command({ label, action }) {
  const [result, setResult] = useState('');
  const command = `lastdb cloud ${action}`;
  useEffect(() => {
    if (result !== 'Copied') return;
    const timer = setTimeout(() => setResult(''), 1600);
    return () => clearTimeout(timer);
  }, [result]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setResult('Copied');
    } catch {
      setResult('Select and copy the command manually.');
    }
  }
  return (
    <div className="sync-command">
      <strong>{label}</strong>
      <code>{command}</code>
      <button type="button" onClick={copy} aria-label={`Copy command to ${label.toLowerCase()}`}>
        Copy
      </button>
      <span role="status">{result}</span>
    </div>
  );
}

export default function SyncNotice({ notice }) {
  const dialog = useRef(null);
  if (typeof notice?.state !== 'string' || !Object.hasOwn(notices, notice.state)) return null;
  const [heading, detail] = notices[notice.state];
  // Never take a URL from an app reply or guess the environment of an older node.
  const billing = notice.billing_environment === 'dev' ? 'https://dev.cloud.lastdb.com/billing'
    : notice.billing_environment === 'prod' ? 'https://cloud.lastdb.com/billing' : null;
  const off = notice.state === 'off';
  const failed = notice.state === 'payment_failed';
  return (
    <section className={`sync-notice ${notice.state}`} aria-label="Cloud sync">
      <div role={off ? 'status' : 'alert'}>
        <strong>{heading}</strong> {detail}
        {failed && <Deadline ms={notice.billing_after_ms} />}
        {billing && (failed || notice.state === 'payment_required') && (
          <> <a href={billing}
            target="_blank" rel="noopener noreferrer">Fix payment</a></>
        )}
      </div>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
        {off ? 'How to resume' : !billing && (failed || notice.state === 'payment_required') ? 'Fix payment' : 'Sync options'}
      </button>
      <dialog ref={dialog} aria-labelledby="sync-heading">
        <form method="dialog">
          <h2 id="sync-heading">{off ? 'Resume cloud sync' : 'Cloud sync options'}</h2>
          <button type="submit">Close</button>
        </form>
        <p>
          Only the owner can run these commands in Terminal. They use your default LastDB home.
          For another home, insert <code>--data-dir PATH</code> after <code>lastdb</code>.
        </p>
        {off ? (
          <Command label="Turn sync on" action="sync on" />
        ) : (
          <>
            {failed && <Command label="Update payment" action="payment portal" />}
            {notice.state !== 'unavailable' && (
              <Command label="Subscribe if your subscription ended" action="payment checkout" />
            )}
            <Command label="Check payment again" action="payment status" />
            <Command label="Turn sync off on this device" action="sync off" />
            {failed && (
              <Command label="Turn sync off and manage your subscription" action="sync off --manage-subscription" />
            )}
            <p>
              Turning sync off stops uploads, downloads and reminders here.
              To cancel billing, complete cancellation in the portal. Cloud deletion deadlines still apply.
            </p>
          </>
        )}
      </dialog>
    </section>
  );
}

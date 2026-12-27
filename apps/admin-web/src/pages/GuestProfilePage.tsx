import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as api from '../lib/api';
import { formatDate, titleCase } from '../lib/format';
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, PageHeader, Select, statusTone } from '../components/ui';

export function GuestProfilePage() {
  const { guestId } = useParams<{ guestId: string }>();
  const [profile, setProfile] = useState<api.GuestProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crmUnavailable, setCrmUnavailable] = useState(false);
  const [basicGuest, setBasicGuest] = useState<api.GuestSummary | null>(null);

  const load = useCallback(async () => {
    if (!guestId) return;
    try {
      setProfile(await api.crm.getProfile(guestId));
      setCrmUnavailable(false);
    } catch (err) {
      // A 403 here means this hotel hasn't switched the CRM module on (or
      // this role can't use it) — fall back to the plain guest record
      // rather than showing a dead end.
      if (err instanceof api.ApiClientError && err.status === 403) {
        setCrmUnavailable(true);
        try {
          setBasicGuest(await api.guests.get(guestId));
        } catch {
          setError('Could not load this guest.');
        }
      } else {
        setError(err instanceof api.ApiClientError ? err.message : 'Could not load this guest.');
      }
    }
  }, [guestId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (crmUnavailable && basicGuest) {
    return (
      <div>
        <PageHeader title={`${basicGuest.firstName} ${basicGuest.lastName}`} />
        <Card>
          <p className="font-body text-sm text-fg/75">
            Guest notes, tags and preferences are part of the CRM module, which isn&apos;t switched on for this hotel (or your role
            doesn&apos;t include it).
          </p>
          <p className="mt-3 font-body text-sm text-fg/60">
            {basicGuest.email ?? 'No email'} · {basicGuest.phone ?? 'No phone'}
          </p>
          <Link to="/modules" className="mt-4 inline-block font-body text-sm text-accent hover:text-accent-dark">
            Manage modules
          </Link>
        </Card>
      </div>
    );
  }

  if (error) return <ErrorBanner message={error} />;
  if (!profile || !guestId) return <p className="font-mono text-sm text-fg/60">Loading…</p>;

  return (
    <div>
      <PageHeader
        title={`${profile.guest.firstName} ${profile.guest.lastName}`}
        action={
          <Link to="/guests" className="font-body text-sm text-fg/60 hover:text-fg">
            ← All guests
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <p className="font-body text-xs text-fg/60">Completed stays</p>
          <p className="mt-2 font-display text-3xl text-fg">{profile.stats.totalStays}</p>
        </Card>
        <Card>
          <p className="font-body text-xs text-fg/60">Lifetime value</p>
          <p className="mt-2 font-display text-3xl text-fg">{profile.stats.lifetimeValue.toLocaleString()}</p>
        </Card>
        <Card>
          <p className="font-body text-xs text-fg/60">Last stay</p>
          <p className="mt-2 font-display text-xl text-fg">
            {profile.stats.lastStayCheckedOutAt ? formatDate(profile.stats.lastStayCheckedOutAt) : '—'}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <NotesSection guestId={guestId} notes={profile.notes} onChanged={load} />

          <Card className="overflow-x-auto p-0">
            <h2 className="px-5 pt-5 font-display text-base text-fg">Stay history</h2>
            {profile.stayHistory.length === 0 ? (
              <EmptyState message="No stays yet." />
            ) : (
              <table className="mt-3 w-full text-left font-body text-sm">
                <tbody className="divide-y divide-fg/5">
                  {profile.stayHistory.map((s) => (
                    <tr key={s.reservationId} className="hover:bg-fg/5">
                      <td className="px-5 py-3 text-fg">
                        <Link to={`/reservations/${s.reservationId}`} className="hover:text-accent">
                          {s.propertyName}
                        </Link>
                        <p className="text-xs text-fg/55">{s.roomTypeName}</p>
                      </td>
                      <td className="px-5 py-3 text-fg/75">
                        {formatDate(s.checkInDate)} – {formatDate(s.checkOutDate)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Badge tone={statusTone(s.status)}>{titleCase(s.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <TagsSection guestId={guestId} tags={profile.tags} onChanged={load} />
          <PreferencesSection guestId={guestId} preferences={profile.preferences} onChanged={load} />
        </div>
      </div>
    </div>
  );
}

function NotesSection({ guestId, notes, onChanged }: { guestId: string; notes: api.GuestProfile['notes']; onChanged: () => Promise<void> }) {
  const [category, setCategory] = useState('GENERAL');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.crm.addNote(guestId, category, body.trim());
      setBody('');
      await onChanged();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not save the note.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <h2 className="font-display text-base text-fg">Notes</h2>
      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        {error && <ErrorBanner message={error} />}
        <div className="flex gap-3">
          <div className="w-40">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="GENERAL">General</option>
              <option value="PREFERENCE">Preference</option>
              <option value="INCIDENT">Incident</option>
              <option value="COMPLIMENT">Compliment</option>
            </Select>
          </div>
          <Input placeholder="Add a note about this guest…" value={body} onChange={(e) => setBody(e.target.value)} />
          <Button type="submit" disabled={submitting || !body.trim()}>
            Add
          </Button>
        </div>
      </form>

      {notes.length === 0 ? (
        <EmptyState message="No notes yet." />
      ) : (
        <ul className="mt-4 divide-y divide-fg/10">
          {notes.map((n) => (
            <li key={n.id} className="py-3">
              <div className="flex items-center gap-2">
                <Badge tone={n.category === 'INCIDENT' ? 'danger' : n.category === 'COMPLIMENT' ? 'success' : 'neutral'}>
                  {n.category.toLowerCase()}
                </Badge>
                <span className="font-mono text-xs text-fg/55">
                  {new Date(n.createdAt).toLocaleString()} {n.authorEmail ? `· ${n.authorEmail}` : ''}
                </span>
              </div>
              <p className="mt-1.5 font-body text-sm text-fg/85">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TagsSection({ guestId, tags, onChanged }: { guestId: string; tags: api.GuestProfile['tags']; onChanged: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await api.crm.addTag(guestId, name.trim());
      setName('');
      await onChanged();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not add the tag.');
    }
  }

  async function handleRemove(tagId: string) {
    try {
      await api.crm.removeTag(guestId, tagId);
      await onChanged();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not remove the tag.');
    }
  }

  return (
    <Card>
      <h2 className="font-display text-base text-fg">Tags</h2>
      {error && <div className="mt-3"><ErrorBanner message={error} /></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        {tags.length === 0 && <span className="font-body text-sm text-fg/55">No tags.</span>}
        {tags.map((t) => (
          <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/15 px-2.5 py-0.5 text-xs text-accent">
            {t.name}
            <button type="button" onClick={() => void handleRemove(t.id)} aria-label={`Remove ${t.name}`} className="text-accent/60 hover:text-accent">
              ×
            </button>
          </span>
        ))}
      </div>
      <form onSubmit={handleAdd} className="mt-4 flex gap-2">
        <Input placeholder="VIP, Corporate…" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!name.trim()}>
          Add
        </Button>
      </form>
    </Card>
  );
}

function PreferencesSection({
  guestId,
  preferences,
  onChanged,
}: {
  guestId: string;
  preferences: api.GuestProfile['preferences'];
  onChanged: () => Promise<void>;
}) {
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!key.trim() || !value.trim()) return;
    setError(null);
    try {
      await api.crm.upsertPreference(guestId, key.trim(), value.trim());
      setKey('');
      setValue('');
      await onChanged();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not save the preference.');
    }
  }

  return (
    <Card>
      <h2 className="font-display text-base text-fg">Preferences</h2>
      {error && <div className="mt-3"><ErrorBanner message={error} /></div>}
      {preferences.length === 0 ? (
        <p className="mt-3 font-body text-sm text-fg/55">None recorded.</p>
      ) : (
        <dl className="mt-3 space-y-2 font-body text-sm">
          {preferences.map((p) => (
            <div key={p.key} className="flex justify-between gap-3">
              <dt className="text-fg/60">{p.key}</dt>
              <dd className="text-right text-fg">{p.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <form onSubmit={handleSave} className="mt-4 space-y-2">
        <Input placeholder="e.g. pillowType" value={key} onChange={(e) => setKey(e.target.value)} />
        <Input placeholder="e.g. firm" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!key.trim() || !value.trim()} className="w-full">
          Save preference
        </Button>
      </form>
    </Card>
  );
}
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { Button, Card, EmptyState, ErrorBanner, Input, Label, PageHeader, Select } from '../components/ui';

export function GuestsPage() {
  const [search, setSearch] = useState('');
  const [list, setList] = useState<api.GuestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const handle = setTimeout(() => {
      api.guests
        .list(search.trim() || undefined)
        .then(setList)
        .catch((err: unknown) => setError(err instanceof api.ApiClientError ? err.message : 'Failed to load guests'));
    }, 200);
    return () => clearTimeout(handle);
  }, [search, reloadKey]);

  return (
    <div>
      <PageHeader title="Guests" action={<Button onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : 'New guest'}</Button>} />

      {showForm && (
        <NewGuestForm
          onCreated={() => {
            setShowForm(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      <div className="mb-4 max-w-sm">
        <Input placeholder="Search by name or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {error && <ErrorBanner message={error} />}

      <Card className="overflow-x-auto p-0">
        {!list || list.length === 0 ? (
          <EmptyState message={list ? 'No guests found.' : 'Loading…'} />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/10 text-xs text-fg/60">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Phone</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/5">
              {list.map((g) => (
                <tr key={g.id} className="hover:bg-fg/5">
                  <td className="px-5 py-3 text-fg">
                    {g.firstName} {g.lastName}
                  </td>
                  <td className="px-5 py-3 text-fg/75">{g.email ?? '—'}</td>
                  <td className="px-5 py-3 text-fg/75">{g.phone ?? '—'}</td>
                  <td className="px-5 py-3 text-right">
                    <Link to={`/guests/${g.id}`} className="text-accent hover:text-accent-dark">
                      Profile
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function NewGuestForm({ onCreated }: { onCreated: () => void }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationality, setNationality] = useState('');
  const [idType, setIdType] = useState<'' | 'passport' | 'national_id' | 'drivers_license'>('');
  const [idNumber, setIdNumber] = useState('');
  const [dob, setDob] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.guests.create({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        nationality: nationality.trim().toUpperCase() || undefined,
        dateOfBirth: dob || undefined,
        idDocumentType: idType || undefined,
        idDocumentNumber: idNumber.trim() || undefined,
        consentGiven: consent,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not create the guest.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mb-6 max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>First name</Label>
            <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
          </div>
          <div>
            <Label>Last name</Label>
            <Input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
          </div>
          <div>
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234…" />
          </div>
          <div>
            <Label>Nationality (2-letter code)</Label>
            <Input value={nationality} onChange={(e) => setNationality(e.target.value)} maxLength={2} placeholder="NG" />
          </div>
          <div>
            <Label>Date of birth</Label>
            <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
          <div>
            <Label>ID document</Label>
            <Select value={idType} onChange={(e) => setIdType(e.target.value as typeof idType)}>
              <option value="">None</option>
              <option value="passport">Passport</option>
              <option value="national_id">National ID</option>
              <option value="drivers_license">Driver&apos;s license</option>
            </Select>
          </div>
          <div>
            <Label>ID number</Label>
            <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} disabled={!idType} />
          </div>
        </div>

        <label className="flex items-start gap-2 font-body text-sm text-fg/75">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
          The guest has agreed to us storing and processing their details for their stay.
        </label>

        <Button type="submit" disabled={submitting || !consent}>
          {submitting ? 'Saving…' : 'Save guest'}
        </Button>
      </form>
    </Card>
  );
}
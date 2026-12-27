import { FormEvent, useState } from 'react';
import * as api from '../lib/api';
import { useFilters } from '../lib/filters';
import { Button, ErrorBanner, Input, Label, Modal } from './ui';

/** The "+ Add Property" form from the top bar; also opened from the Properties page. */
export function AddPropertyModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (property: api.Property) => void }) {
  const { reloadProperties, setPropertyId } = useFilters();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const property = await api.properties.create({
        name: name.trim(),
        city: city.trim() || undefined,
        country: country.trim().toUpperCase() || undefined,
        timezone: timezone.trim() || 'UTC',
      });
      await reloadProperties();
      setPropertyId(property.id); // jump straight into the property just added
      onCreated?.(property);
      onClose();
    } catch (err) {
      setError(err instanceof api.ApiClientError ? err.message : 'Could not add the property.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Add property" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div>
          <Label>Property name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Harbour View Hotel" required autoFocus />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Label>City</Label>
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lagos" />
          </div>
          <div>
            <Label>Country</Label>
            <Input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="NG" maxLength={2} />
          </div>
        </div>
        <div>
          <Label>Time zone</Label>
          <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
        </div>
        <p className="font-body text-xs text-fg/55">You can add room types and rooms next.</p>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || !name.trim()}>
            {submitting ? 'Adding…' : 'Add property'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
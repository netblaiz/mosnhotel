import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { AddPropertyModal } from '../components/AddPropertyModal';
import { Icon } from '../components/icons';
import { Button, Card, EmptyState, Skeleton } from '../components/ui';

export function PropertiesPage() {
  const { can } = useAuth();
  const { properties, propertiesLoaded, setPropertyId } = useFilters();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  function manageRooms(id: string) {
    setPropertyId(id);
    navigate('/rooms');
  }

  if (!propertiesLoaded) return <Skeleton className="h-48 w-full" />;

  return (
    <div>
      <Card className="overflow-x-auto p-0">
        {properties.length === 0 ? (
          <div className="py-12 text-center">
            <EmptyState message="No properties yet." />
            {can('property:manage') && (
              <Button onClick={() => setAdding(true)}>
                <Icon name="plus" className="h-4 w-4" /> Add your first property
              </Button>
            )}
          </div>
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/[0.06] text-xs text-fg/55">
              <tr>
                <th className="px-5 py-3 font-semibold">Property</th>
                <th className="px-5 py-3 font-semibold">Location</th>
                <th className="px-5 py-3 text-right font-semibold">Rooms</th>
                <th className="px-5 py-3 text-right font-semibold">Room types</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/[0.06]">
              {properties.map((p) => (
                <tr key={p.id} className="hover:bg-fg/[0.03]">
                  <td className="px-5 py-3.5 font-semibold text-fg">{p.name}</td>
                  <td className="px-5 py-3.5 text-fg/65">{[p.city, p.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="tabular px-5 py-3.5 text-right text-fg">{p._count?.rooms ?? 0}</td>
                  <td className="tabular px-5 py-3.5 text-right text-fg">{p._count?.roomTypes ?? 0}</td>
                  <td className="px-5 py-3.5 text-right">
                    <button onClick={() => manageRooms(p.id)} className="font-semibold text-accent hover:text-accent-dark">
                      Manage rooms →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {adding && <AddPropertyModal onClose={() => setAdding(false)} onCreated={() => navigate('/rooms')} />}
    </div>
  );
}
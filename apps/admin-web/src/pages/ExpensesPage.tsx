import { FormEvent, useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/filters';
import { formatDate, formatRangeLabel, money, titleCase, toIsoDate } from '../lib/format';
import { Icon } from '../components/icons';
import { Badge, Button, Card, ConfirmButton, EmptyState, ErrorBanner, Input, Label, Pager, Select, Skeleton } from '../components/ui';

const PAGE_SIZE = 20;
const CATEGORIES: api.ExpenseCategory[] = ['PAYROLL', 'UTILITIES', 'SUPPLIES', 'MAINTENANCE', 'MARKETING', 'OTHER'];
type Listing = Awaited<ReturnType<typeof api.expenses.list>>;

export function ExpensesPage() {
  const { can } = useAuth();
  const { propertyId, range } = useFilters();
  const canWrite = can('expense:write');
  const [category, setCategory] = useState<api.ExpenseCategory | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await api.expenses.list({
          propertyId: propertyId ?? undefined,
          category: category || undefined,
          from: range.from,
          to: range.to,
          page,
          pageSize: PAGE_SIZE,
        }),
      );
      setError(null);
    } catch (err) {
      setError(api.errorText(err, 'Could not load expenses.'));
    }
  }, [propertyId, category, range.from, range.to, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(id: string) {
    try {
      await api.expenses.remove(id);
      await load();
    } catch (err) {
      setError(api.errorText(err, 'Could not delete the expense.'));
    }
  }

  const top = data?.byCategory[0]?.amount ?? 0;

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} />}
      <p className="font-body text-sm text-fg/60">Expenses incurred {formatRangeLabel(range)}.</p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <p className="font-body text-xs text-fg/55">Total spend</p>
          {data ? <p className="tabular mt-1 font-display text-[34px] font-semibold leading-tight text-fg">{money(data.totalAmount)}</p> : <Skeleton className="mt-1 h-9 w-36" />}
        </Card>
        <Card className="lg:col-span-2">
          <p className="mb-3 font-body text-xs text-fg/55">By category</p>
          {!data ? (
            <Skeleton className="h-16 w-full" />
          ) : data.byCategory.length === 0 ? (
            <p className="font-body text-sm text-fg/55">Nothing recorded in this period.</p>
          ) : (
            <ul className="space-y-2">
              {data.byCategory.map((c) => (
                <li key={c.category} className="flex items-center gap-3 font-body text-sm">
                  <span className="w-24 shrink-0 text-fg/70">{titleCase(c.category)}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-fg/[0.06]">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${top > 0 ? (c.amount / top) * 100 : 0}%` }} />
                  </span>
                  <span className="tabular w-24 shrink-0 text-right font-semibold text-fg">{money(c.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-48">
          <Select
            aria-label="Category"
            value={category}
            onChange={(e) => {
              setPage(1);
              setCategory(e.target.value as typeof category);
            }}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {titleCase(c)}
              </option>
            ))}
          </Select>
        </div>
        {canWrite && (
          <Button onClick={() => setAdding((v) => !v)}>
            <Icon name="plus" className="h-4 w-4" /> {adding ? 'Close' : 'Add expense'}
          </Button>
        )}
      </div>

      {adding && (
        <AddExpenseForm
          onDone={async () => {
            setAdding(false);
            await load();
          }}
        />
      )}

      <Card className="overflow-x-auto p-0">
        {!data ? (
          <div className="p-5">
            <Skeleton className="h-40 w-full" />
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState message="No expenses in this period." />
        ) : (
          <table className="w-full text-left font-body text-sm">
            <thead className="border-b border-fg/[0.06] text-xs text-fg/55">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Description</th>
                <th className="px-5 py-3 font-semibold">Category</th>
                <th className="px-5 py-3 font-semibold">Property</th>
                <th className="px-5 py-3 text-right font-semibold">Amount</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-fg/[0.06]">
              {data.items.map((e) => (
                <tr key={e.id} className="hover:bg-fg/[0.03]">
                  <td className="tabular whitespace-nowrap px-5 py-3 text-fg/65">{formatDate(e.incurredAt)}</td>
                  <td className="px-5 py-3">
                    <p className="font-semibold text-fg">{e.description}</p>
                    {e.vendor && <p className="text-xs text-fg/55">{e.vendor}</p>}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone="neutral">{titleCase(e.category)}</Badge>
                  </td>
                  <td className="px-5 py-3 text-fg/70">{e.propertyName}</td>
                  <td className="tabular px-5 py-3 text-right font-semibold text-fg">{money(e.amount, e.currency, 2)}</td>
                  <td className="px-5 py-3 text-right">{canWrite && <ConfirmButton label="Delete" onConfirm={() => void remove(e.id)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />}
    </div>
  );
}

function AddExpenseForm({ onDone }: { onDone: () => Promise<void> }) {
  const { properties, propertyId } = useFilters();
  const [chosen, setChosen] = useState(propertyId ?? properties[0]?.id ?? '');
  const [category, setCategory] = useState<api.ExpenseCategory>('SUPPLIES');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => toIsoDate(new Date()));
  const [vendor, setVendor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.expenses.create({
        propertyId: chosen,
        category,
        description: description.trim(),
        amount: Number(amount),
        incurredAt: date,
        vendor: vendor.trim() || undefined,
      });
      await onDone();
    } catch (err) {
      setError(api.errorText(err, 'Could not add the expense.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <Label>Property</Label>
            <Select value={chosen} onChange={(e) => setChosen(e.target.value)} required>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as api.ExpenseCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {titleCase(c)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Amount</Label>
            <Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div>
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Linen and toiletries" required maxLength={200} />
          </div>
          <div>
            <Label>Vendor (optional)</Label>
            <Input value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </div>
        </div>
        <Button type="submit" disabled={saving || !chosen || !description.trim() || !amount}>
          {saving ? 'Saving…' : 'Add expense'}
        </Button>
      </form>
    </Card>
  );
}
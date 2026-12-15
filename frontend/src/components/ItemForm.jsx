import { useEffect, useState } from 'react';
import { STATUSES } from '../api.js';

const EMPTY = {
  name: '',
  category: '',
  quantity: 1,
  location: '',
  status: 'unpacked',
  notes: '',
};

export default function ItemForm({ initialItem, onSubmit, onCancel, submitting }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (initialItem) {
      setForm({
        name: initialItem.name ?? '',
        category: initialItem.category ?? '',
        quantity: initialItem.quantity ?? 1,
        location: initialItem.location ?? '',
        status: initialItem.status ?? 'unpacked',
        notes: initialItem.notes ?? '',
      });
    } else {
      setForm(EMPTY);
    }
  }, [initialItem]);

  const update = (field) => (e) => {
    const value = field === 'quantity' ? Number(e.target.value) : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ok = await onSubmit({ ...form, quantity: Number.isFinite(form.quantity) ? form.quantity : 0 });
    if (ok && !initialItem) setForm(EMPTY);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2"
    >
      <div className="md:col-span-2">
        <h2 className="text-lg font-semibold text-slate-900">
          {initialItem ? `Edit "${initialItem.name}"` : 'Add a new item'}
        </h2>
        <p className="text-sm text-slate-500">
          {initialItem
            ? 'Update the details and save your changes.'
            : 'Track something new for the move.'}
        </p>
      </div>

      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" className="input" required value={form.name} onChange={update('name')} placeholder="e.g. Desk lamp" />
      </div>

      <div>
        <label className="label" htmlFor="category">Category</label>
        <input id="category" className="input" required value={form.category} onChange={update('category')} placeholder="e.g. Electronics" />
      </div>

      <div>
        <label className="label" htmlFor="quantity">Quantity</label>
        <input id="quantity" type="number" min="0" className="input" value={form.quantity} onChange={update('quantity')} />
      </div>

      <div>
        <label className="label" htmlFor="location">Location</label>
        <input id="location" className="input" value={form.location} onChange={update('location')} placeholder="e.g. Box 1, Shelf" />
      </div>

      <div>
        <label className="label" htmlFor="status">Status</label>
        <select id="status" className="input" value={form.status} onChange={update('status')}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="md:col-span-2">
        <label className="label" htmlFor="notes">Notes</label>
        <textarea id="notes" className="input min-h-[72px]" value={form.notes} onChange={update('notes')} placeholder="Anything to remember..." />
      </div>

      <div className="flex justify-end gap-2 md:col-span-2">
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : initialItem ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </form>
  );
}

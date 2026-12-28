import StatusBadge from './StatusBadge.jsx';

export default function ItemTable({ items, onEdit, onDelete, loading, shared = false }) {
  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-slate-500 shadow-sm">
        Loading items...
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
        <h3 className="text-base font-semibold text-slate-700">No items yet</h3>
        <p className="mt-1 text-sm text-slate-500">
          Add your first item using the form above to start tracking your move.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
      <div className="overflow-x-auto print:overflow-visible">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Qty</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Notes</th>
              {shared && <th className="px-4 py-3">Added by</th>}
              <th className="px-4 py-3 text-right print:hidden">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-slate-900">{item.name}</td>
                <td className="px-4 py-3 text-slate-700">{item.category}</td>
                <td className="px-4 py-3 text-slate-700">{item.quantity}</td>
                <td className="px-4 py-3 text-slate-700">{item.location || <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
                <td className="px-4 py-3 max-w-xs text-slate-600">
                  {item.notes
                    ? <span className="line-clamp-2 print:line-clamp-none">{item.notes}</span>
                    : <span className="text-slate-400">—</span>}
                </td>
                {shared && (
                  <td className="px-4 py-3 text-slate-600">
                    <div>{item.added_by}</div>
                    {item.updated_by && item.updated_by !== item.added_by && (
                      <div className="text-xs text-slate-400">edited by {item.updated_by}</div>
                    )}
                  </td>
                )}
                <td className="px-4 py-3 text-right print:hidden">
                  <div className="flex justify-end gap-2">
                    <button className="btn-secondary" onClick={() => onEdit(item)}>Edit</button>
                    <button className="btn-danger" onClick={() => onDelete(item)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

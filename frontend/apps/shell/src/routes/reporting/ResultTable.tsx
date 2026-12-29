type Cols = { name: string; label: string }[]

/** A simple scrollable table for dynamic report/dataset columns. */
export function ResultTable({ columns, rows }: { columns: Cols; rows: Record<string, unknown>[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead>
          <tr className="border-b border-line text-left text-muted">
            {columns.map((c) => (
              <th key={c.name} className="px-2 py-1 font-semibold">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-line">
              {columns.map((c) => (
                <td key={c.name} className="px-2 py-1">{String(row[c.name] ?? '')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-2 py-4 text-muted">No rows.</p>}
    </div>
  )
}

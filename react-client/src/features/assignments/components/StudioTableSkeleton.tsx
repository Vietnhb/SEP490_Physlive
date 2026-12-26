/** Loading state of a canvas table: the real header and shimmering bars (the canvas's .sk), never a Radix table. */
export default function StudioTableSkeleton({ headers, rows = 5, rowHeight, columns, minWidth, phoneHide, label = "Đang tải…" }: Readonly<{ headers: readonly string[]; rows?: number; rowHeight?: number; /** Share of each column in the filled table, in percent. */ columns?: readonly number[]; /** The filled table scrolls sideways below this width. */ minWidth?: number; /** Columns left out on a phone, as in the filled table: "2 3". */ phoneHide?: string; label?: string }>) {
  const widths = ["68%", "52%", "60%", "44%", "36%", "30%"];
  return <div aria-live="polite" aria-atomic="true" aria-busy="true" aria-label={label}>
    <div className="table-scroll"><table className="table" data-phone-hide={phoneHide} style={columns && { tableLayout: "fixed", minWidth }}>
      {columns && <colgroup>{headers.map((header, column) => <col key={`${header} ${column}`} style={{ width: `${columns[column]}%` }} />)}</colgroup>}
      <thead><tr>{headers.map((header, column) => <th scope="col" key={`${header} ${column}`}>{header || <span className="sr">Thao tác</span>}</th>)}</tr></thead>
      <tbody>{Array.from({ length: rows }, (_, row) => <tr key={row} style={{ height: rowHeight }}>{headers.map((header, column) =>
        <td key={`${header} ${column}`}><span className="sk" style={{ height: 12, width: widths[(column + row) % widths.length] }} /></td>)}</tr>)}</tbody>
    </table></div>
  </div>;
}

// Exports account rows as CSV, or as JSON with --json.

export type Row = { name: string; email: string; plan: string }

export type ExportOptions = { json: boolean; separator: string }

const COLUMNS = ["name", "email", "plan"] as const

export function exportRows(rows: Row[], options: ExportOptions): string {
  if (options.json) {
    return JSON.stringify(rows)
  }
  const header = COLUMNS.join(options.separator)
  const lines = rows.map((row) => COLUMNS.map((column) => row[column]).join(options.separator))
  return [header, ...lines].join("\n")
}

import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { D1Database, D1PreparedStatement, D1Result, D1Row } from "../src/worker.ts"

const migrations = join(import.meta.dirname, "../migrations")

class Statement implements D1PreparedStatement {
  readonly query: string
  readonly values: readonly (string | number)[]
  constructor(query: string, values: readonly (string | number)[] = []) {
    this.query = query
    this.values = values
  }
  bind(...values: (string | number)[]): D1PreparedStatement {
    return new Statement(this.query, values)
  }
}

const plain = (row: Record<string, unknown>): D1Row =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      typeof value === "number" ? value : String(value),
    ]),
  )

/** An empty D1 database in memory. SQLite runs the real migrations and the real queries. */
export function memoryD1(): D1Database & { sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:")
  for (const file of readdirSync(migrations).toSorted()) {
    sqlite.exec(readFileSync(join(migrations, file), "utf8"))
  }
  const run = (statement: D1PreparedStatement): D1Result => {
    if (!(statement instanceof Statement)) throw new Error("The statement is from another database")
    return {
      results: sqlite
        .prepare(statement.query)
        .all(...statement.values)
        .map(plain),
    }
  }
  return {
    sqlite,
    prepare: (query) => new Statement(query),
    batch: (statements) => {
      sqlite.exec("BEGIN")
      try {
        const results = statements.map(run)
        sqlite.exec("COMMIT")
        return Promise.resolve(results)
      } catch (error) {
        sqlite.exec("ROLLBACK")
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
  }
}

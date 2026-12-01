import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { D1Sql } from "../server/cloudflare/d1";

export async function sqliteFixture(cleanup: Array<() => Promise<unknown>>) {
  const sqlite = new DatabaseSync(":memory:");
  cleanup.push(async () => sqlite.close());
  const migrations = new URL("../deploy/cloudflare/d1/", import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(new URL(file, migrations), "utf8"));
  }

  return new D1Sql(async statements => {
    sqlite.exec("BEGIN");
    try {
      const results = statements.map(({ sql, params }) => {
        const ordered: typeof params = [];
        const statement = sql.replace(/\?(\d+)/g, (_placeholder, index) => {
          ordered.push(params[Number(index) - 1]);
          return "?";
        });
        return sqlite.prepare(statement).all(...ordered);
      });
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  });
}

import dotenv from "dotenv";
import pg from "pg";

const { Client } = pg;
const CURRENT_OWNER_LOGIN = "Maxim_Bulkin";
const NEW_OWNER_LOGIN = "Hillesi_Hardware";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

for (const envPath of [".env.development.local", ".env.local", ".env.development", ".env"]) {
  dotenv.config({ path: envPath, quiet: true });
}

function stop(message) {
  console.error(message);
  process.exitCode = 1;
}

async function renameLocalOwner() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    stop("Не найден DATABASE_URL. Логин владельца не изменён.");
    return;
  }

  let host;
  try {
    host = new URL(connectionString).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    stop("DATABASE_URL имеет неверный формат. Логин владельца не изменён.");
    return;
  }
  if (!LOOPBACK_HOSTS.has(host)) {
    stop("Отказ: переименование разрешено только в локальной БД (localhost/loopback). Логин владельца не изменён.");
    return;
  }

  const client = new Client({ connectionString, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();

    const alreadyRenamed = await client.query(
      "SELECT id, role FROM users WHERE username = $1 LIMIT 2",
      [NEW_OWNER_LOGIN],
    );
    if (alreadyRenamed.rowCount === 1 && alreadyRenamed.rows[0].role === "owner") {
      console.log("Локальный логин владельца уже установлен: Hillesi_Hardware. Пароль не менялся.");
      return;
    }
    if (alreadyRenamed.rowCount > 0) {
      stop("Логин Hillesi_Hardware уже занят другой учётной записью. Изменений нет.");
      return;
    }

    await client.query("BEGIN");
    try {
      const currentOwner = await client.query(
        "SELECT id, role FROM users WHERE username = $1 FOR UPDATE",
        [CURRENT_OWNER_LOGIN],
      );
      if (currentOwner.rowCount !== 1 || currentOwner.rows[0].role !== "owner") {
        await client.query("ROLLBACK");
        stop("Не найдена ровно одна учётная запись владельца Maxim_Bulkin. Логин не изменён.");
        return;
      }

      const duplicate = await client.query(
        "SELECT id FROM users WHERE username = $1 LIMIT 1",
        [NEW_OWNER_LOGIN],
      );
      if (duplicate.rowCount > 0) {
        await client.query("ROLLBACK");
        stop("Логин Hillesi_Hardware уже занят. Логин владельца не изменён.");
        return;
      }

      const updated = await client.query(
        "UPDATE users SET username = $1 WHERE id = $2 AND role = 'owner'",
        [NEW_OWNER_LOGIN, currentOwner.rows[0].id],
      );
      if (updated.rowCount !== 1) {
        await client.query("ROLLBACK");
        stop("Владелец не был обновлён ровно один раз. Логин не изменён.");
        return;
      }
      await client.query("COMMIT");
      console.log("Локальный логин владельца изменён на Hillesi_Hardware. Пароль и история аудита оставлены без изменений.");
      console.log("Войдите заново с новым логином и прежним паролем.");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  } catch {
    stop("Не удалось подключиться к локальной БД или обновить логин. Проверьте, что локальный PostgreSQL запущен; подробности подключения не выводятся.");
  } finally {
    await client.end().catch(() => undefined);
  }
}

await renameLocalOwner();

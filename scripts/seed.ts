import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "dotenv";
import { closeDbPool, getDbPool } from "../lib/db/client";

config({ path: ".env.local" });

type RoomSeed = {
  type: string;
  pricePerNight: number;
  baseGuests: number;
  capacity: number;
  unitsAvailable: number;
};

const resortRooms: RoomSeed[] = [
  {
    type: "Garden Room",
    pricePerNight: 4500,
    baseGuests: 2,
    capacity: 2,
    unitsAvailable: 10,
  },
  {
    type: "Deluxe Room",
    pricePerNight: 6000,
    baseGuests: 2,
    capacity: 3,
    unitsAvailable: 10,
  },
  {
    type: "Lake View Villa",
    pricePerNight: 9500,
    baseGuests: 2,
    capacity: 4,
    unitsAvailable: 15,
  },
  {
    type: "Family Suite",
    pricePerNight: 12000,
    baseGuests: 4,
    capacity: 6,
    unitsAvailable: 15,
  },
];

const legacyRoomNames: Record<string, string> = {
  "Standard Room": "Garden Room",
  "Garden Suite": "Lake View Villa",
  "Family Villa": "Family Suite",
};

function dateAfterToday(days: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function seed(): Promise<void> {
  const pool = getDbPool();
  const schema = await readFile(
    resolve(process.cwd(), "lib/db/schema.sql"),
    "utf8",
  );

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(schema);

    for (const [legacyName, currentName] of Object.entries(legacyRoomNames)) {
      await client.query(
        `UPDATE rooms SET type = $1 WHERE type = $2 AND NOT EXISTS (SELECT 1 FROM rooms WHERE type = $1)`,
        [currentName, legacyName],
      );
    }

    const inventoryDates = Array.from({ length: 365 }, (_, index) =>
      dateAfterToday(index + 1),
    );
    const firstInventoryDate = inventoryDates[0];
    const lastInventoryDate = inventoryDates.at(-1);

    for (const room of resortRooms) {
      await client.query(
        `
          INSERT INTO rooms (type, price_per_night, base_guests, capacity)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (type) DO UPDATE SET
            price_per_night = EXCLUDED.price_per_night,
            base_guests = EXCLUDED.base_guests,
            capacity = EXCLUDED.capacity
        `,
        [room.type, room.pricePerNight, room.baseGuests, room.capacity],
      );

      await client.query(
        `DELETE FROM inventory
          WHERE room_type = $1
            AND (date < $2::date OR date > $3::date)`,
        [room.type, firstInventoryDate, lastInventoryDate],
      );

      await client.query(
        `
          INSERT INTO inventory (room_type, date, units_available)
          SELECT $1, inventory_date::date, $3
            FROM unnest($2::date[]) AS inventory_date
          ON CONFLICT (room_type, date) DO UPDATE SET
            units_available = EXCLUDED.units_available
        `,
        [room.type, inventoryDates, room.unitsAvailable],
      );
    }

    await client.query("COMMIT");
    console.log(
      `Seeded ${resortRooms.length} Ramanji room types across 365 days of inventory.`,
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await closeDbPool();
  }
}

seed().catch((error: unknown) => {
  console.error("Database seed failed:", error);
  process.exitCode = 1;
});

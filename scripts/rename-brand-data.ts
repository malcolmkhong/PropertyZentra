/**
 * [INPUT]: depends on PrismaClient and DATABASE_URL from @/lib/core/db environment
 * [OUTPUT]: updates existing text values that contain the former brand to PropertyZentra
 * [POS]: one-off data migration under scripts; complements the source-code rename and does not alter schema
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PrismaClient } from "@prisma/client";

type TextColumn = {
  table_schema: string;
  table_name: string;
  column_name: string;
};

const prisma = new PrismaClient();
const oldBrandTitle = "Rumah" + "IQ";
const oldBrandCapitalized = "Rumah" + "iq";
const oldBrandLower = "rumah" + "iq";
const pattern = `%${oldBrandLower}%`;

const columns = await prisma.$queryRaw<TextColumn[]>`
  SELECT c.table_schema, c.table_name, c.column_name
  FROM information_schema.columns c
  JOIN information_schema.tables t
    ON t.table_schema = c.table_schema
   AND t.table_name = c.table_name
  WHERE c.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
    AND c.data_type IN ('text', 'character varying', 'citext')
  ORDER BY c.table_name, c.column_name
`;

const updates: string[] = [];
const skipped: string[] = [];

for (const column of columns) {
  const sql = `
    UPDATE ${'"' + column.table_schema + '"'}.${'"' + column.table_name + '"'}
    SET ${'"' + column.column_name + '"'} = replace(
      replace(
        replace(${'"' + column.column_name + '"'}, oldBrandTitle, 'PropertyZentra'),
        oldBrandCapitalized,
        'PropertyZentra'
      ),
      oldBrandLower,
      'propertyzentra'
    )
    WHERE ${'"' + column.column_name + '"'} ILIKE $1
      AND NOT EXISTS (
        SELECT 1
        FROM ${'"' + column.table_schema + '"'}.${'"' + column.table_name + '"'} other
        WHERE other.${'"' + column.column_name + '"'} = replace(
          replace(
            replace(${'"' + column.column_name + '"'}, oldBrandTitle, 'PropertyZentra'),
            oldBrandCapitalized,
            'PropertyZentra'
          ),
          oldBrandLower,
          'propertyzentra'
        )
      )
  `;
  const updated = await prisma.$executeRawUnsafe(sql, pattern);
  const remaining = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
    `SELECT count(*)::bigint AS count FROM ${'"' + column.table_schema + '"'}.${'"' + column.table_name + '"'} WHERE ${'"' + column.column_name + '"'} ILIKE $1`,
    pattern,
  );
  if (updated > 0) updates.push(`${column.table_name}.${column.column_name}: ${updated}`);
  if (remaining[0]?.count > BigInt(0)) skipped.push(`${column.table_name}.${column.column_name}: ${remaining[0].count}`);
}

console.log(updates.length ? `Updated:\n${updates.join("\n")}` : "No old-brand values updated");
if (skipped.length) console.log(`Skipped due to target collision:\n${skipped.join("\n")}`);
await prisma.$disconnect();

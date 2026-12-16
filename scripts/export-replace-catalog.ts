import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../apps/api/src/generated/prisma/client.js";
import {
  getSeedJobTypes,
  getSeedVerticals,
  replaceCatalogInPrisma,
} from "../apps/api/src/domain/catalog.service.js";
import { resolveDatabaseUrl } from "../apps/api/src/infrastructure/database/client.js";

function csvEscape(value: unknown): string {
  const raw = value == null ? "" : String(value);
  if (/[",\n\r]/.test(raw)) return `"${raw.replace(/"/g, '""')}"`;
  return raw;
}

function toCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => csvEscape(row[header])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const exportDir = path.join(
    process.env.USERPROFILE ?? process.cwd(),
    "Desktop",
    "temp",
    "cursor"
  );
  mkdirSync(exportDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: resolveDatabaseUrl() }),
  });

  try {
    const verticals = await prisma.serviceVertical.findMany({
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });
    const jobs = await prisma.serviceJobType.findMany({
      include: { vertical: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });
    const providerSkills = await prisma.providerSkill.findMany({
      include: {
        jobType: true,
        provider: { select: { id: true, name: true, user: { select: { phone: true } } } },
      },
    });
    const providerVerticals = await prisma.providerVertical.findMany({
      include: {
        vertical: true,
        provider: { select: { id: true, name: true, user: { select: { phone: true } } } },
      },
    });

    const verticalCsv = path.join(exportDir, `catalog-verticals-${stamp}.csv`);
    const jobsCsv = path.join(exportDir, `catalog-job-types-${stamp}.csv`);
    const skillsCsv = path.join(exportDir, `provider-skills-${stamp}.csv`);
    const providerVerticalsCsv = path.join(exportDir, `provider-verticals-${stamp}.csv`);

    writeFileSync(
      verticalCsv,
      toCsv(
        ["id", "code", "label", "hint", "sortOrder", "status", "createdAt", "updatedAt"],
        verticals.map((row) => ({
          id: row.id,
          code: row.code,
          label: row.label,
          hint: row.hint,
          sortOrder: row.sortOrder,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
      ),
      "utf8"
    );

    writeFileSync(
      jobsCsv,
      toCsv(
        [
          "id",
          "code",
          "label",
          "hint",
          "legacyValue",
          "sortOrder",
          "status",
          "verticalCode",
          "verticalLabel",
          "createdAt",
          "updatedAt",
        ],
        jobs.map((row) => ({
          id: row.id,
          code: row.code,
          label: row.label,
          hint: row.hint,
          legacyValue: row.legacyValue,
          sortOrder: row.sortOrder,
          status: row.status,
          verticalCode: row.vertical.code,
          verticalLabel: row.vertical.label,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
      ),
      "utf8"
    );

    writeFileSync(
      skillsCsv,
      toCsv(
        ["id", "providerId", "providerName", "providerPhone", "jobTypeCode", "jobTypeLabel", "createdAt"],
        providerSkills.map((row) => ({
          id: row.id,
          providerId: row.providerId,
          providerName: row.provider.name,
          providerPhone: row.provider.user?.phone,
          jobTypeCode: row.jobType.code,
          jobTypeLabel: row.jobType.label,
          createdAt: row.createdAt.toISOString(),
        }))
      ),
      "utf8"
    );

    writeFileSync(
      providerVerticalsCsv,
      toCsv(
        ["id", "providerId", "providerName", "providerPhone", "verticalCode", "verticalLabel", "createdAt"],
        providerVerticals.map((row) => ({
          id: row.id,
          providerId: row.providerId,
          providerName: row.provider.name,
          providerPhone: row.provider.user?.phone,
          verticalCode: row.vertical.code,
          verticalLabel: row.vertical.label,
          createdAt: row.createdAt.toISOString(),
        }))
      ),
      "utf8"
    );

    console.log(`Exported ${verticals.length} verticals → ${verticalCsv}`);
    console.log(`Exported ${jobs.length} job types → ${jobsCsv}`);
    console.log(`Exported ${providerSkills.length} provider skills → ${skillsCsv}`);
    console.log(`Exported ${providerVerticals.length} provider verticals → ${providerVerticalsCsv}`);

    await replaceCatalogInPrisma(prisma);

    console.log(
      `Replaced catalog with seed: ${getSeedVerticals().length} verticals, ${getSeedJobTypes().length} job types.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import mongoose from 'mongoose';
import { normalizeSearchText } from '../src/common/utils/text-normalize';
import { buildPlaceSearchText } from '../src/modules/places/providers/vn-admin-aliases';
import { PlaceEntity, PlaceSchema } from '../src/modules/places/schemas/place.schema';
import { ImportJobEntity, ImportJobSchema } from '../src/modules/places/schemas/import-job.schema';

function loadEnv() {
  const envPath = resolve(__dirname, '..', '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

async function main() {
  loadEnv();
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/studyspace';
  console.log(`Connecting to MongoDB (${uri.replace(/\/\/[^@]+@/, '//***@')})...`);
  await mongoose.connect(uri);

  const PlaceModel = mongoose.model(PlaceEntity.name, PlaceSchema);
  const ImportJobModel = mongoose.model(ImportJobEntity.name, ImportJobSchema);

  console.log('Syncing Place & ImportJob indexes (2dsphere, externalId, text search, region, source)...');
  await PlaceModel.syncIndexes();
  await ImportJobModel.syncIndexes();

  // Backfill normalized searchText + nameNormalized in streaming cursor (no RAM bloat)
  const cursor = PlaceModel.find({}).cursor();
  let updated = 0;
  let scanned = 0;
  for await (const doc of cursor) {
    scanned += 1;
    const nameNormalized = normalizeSearchText(doc.name);
    const searchText = buildPlaceSearchText({
      name: doc.name,
      addressLine1: doc.address?.line1,
      addressDisplay: doc.address?.displayText,
      provinceCode: doc.address?.provinceCode,
      category: doc.category,
      subcategory: doc.subcategory,
      amenities: doc.amenities,
    });
    if (doc.nameNormalized !== nameNormalized || doc.searchText !== searchText) {
      await PlaceModel.updateOne({ _id: doc._id }, { $set: { nameNormalized, searchText } });
      updated += 1;
    }
  }

  console.log(`Done! Scanned ${scanned} places, backfilled searchText on ${updated} documents.`);
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});

import mongoose from 'mongoose';

/** Integration tests need a REAL MongoDB replica set. Set TEST_MONGODB_URI (CI does this via a service container). */
export const TEST_URI = process.env.TEST_MONGODB_URI;
export const hasMongo = Boolean(TEST_URI);

export async function connectTestDb(): Promise<void> {
  const dbName = `krishihaat_test_${process.pid}_${Date.now()}`;
  await mongoose.connect(TEST_URI as string, { dbName, serverSelectionTimeoutMS: 8000 });
}

export async function dropAndDisconnect(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

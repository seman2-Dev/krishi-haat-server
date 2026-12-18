import mongoose from 'mongoose';

let connecting: Promise<typeof mongoose> | null = null;

/** Connects once and reuses the connection (important for serverless hosts). */
export function connectDb(uri: string, dbName: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!connecting) {
    connecting = mongoose
      .connect(uri, { dbName, serverSelectionTimeoutMS: 8000, maxPoolSize: 10 })
      .catch((err) => {
        connecting = null; // allow retry
        throw err;
      });
  }
  return connecting;
}

export async function disconnectDb(): Promise<void> {
  connecting = null;
  await mongoose.disconnect();
}

export function dbState(): 'connected' | 'connecting' | 'disconnected' | 'disconnecting' {
  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

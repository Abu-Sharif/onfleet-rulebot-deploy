import mongoose from "mongoose";

export async function connectMongo(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is required in environment");
  }
  await mongoose.connect(uri);
  console.log("MongoDB connected");
}

export function isMongoConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

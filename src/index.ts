import "dotenv/config";
import app from "./app";
import { connectMongo } from "./db/connect";

const PORT = process.env.PORT ?? 3001;

async function start() {
  await connectMongo();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});

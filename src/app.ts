import express from "express";
import { isMongoConnected } from "./db/connect";
import conversationsRouter from "./routes/conversations";

const app = express();

app.use(express.json());

app.use("/api/conversations", conversationsRouter);

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "onfleet-rules-engine",
    db: isMongoConnected() ? "connected" : "disconnected",
  });
});

export default app;

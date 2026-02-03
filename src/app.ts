import express from "express";
import { isMongoConnected } from "./db/connect";

const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "onfleet-rules-engine",
    db: isMongoConnected() ? "connected" : "disconnected",
  });
});

export default app;

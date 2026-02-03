import express from "express";
import { isMongoConnected } from "./db/connect";
import conversationsRouter from "./routes/conversations";
import rulesRouter from "./routes/rules";

const app = express();

app.use(express.json());

app.use("/api/conversations", conversationsRouter);
app.use("/api/rules", rulesRouter);

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "onfleet-rules-engine",
    db: isMongoConnected() ? "connected" : "disconnected",
  });
});

export default app;

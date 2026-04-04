require("dotenv").config();

console.log(
  "[boot] legal-notion-backend",
  "pid=" + process.pid,
  "node=" + process.version,
  "PORT=" + (process.env.PORT || "(default 3000)")
);

const { connectDB } = require("./config/db");
const { app } = require("./app");
const { logConsultationEmailStartup } = require("./services/consultationNotifyEmail");

const port = Number(process.env.PORT) || 3000;

console.log("[boot] loading app, connecting MongoDB…");

connectDB()
  .then(() => {
    app.listen(port, () => {
      console.log(`[boot] Server listening on port ${port}`);
      logConsultationEmailStartup();
    });
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  });

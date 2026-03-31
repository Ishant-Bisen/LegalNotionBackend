const mongoose = require("mongoose");

function logConnectionSummary() {
  const c = mongoose.connection;
  const host = c.host || "(unknown host)";
  const dbName = c.name || "(unknown db)";
  const viaSrv = String(process.env.MONGODB_URI || "").startsWith("mongodb+srv://");
  console.log(
    `MongoDB connected: database "${dbName}" @ ${host}${viaSrv ? " (Atlas / mongodb+srv)" : ""}`
  );
}

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set");
  }
  await mongoose.connect(uri);
  await mongoose.connection.db.admin().command({ ping: 1 });
  logConnectionSummary();
}

module.exports = { connectDB };

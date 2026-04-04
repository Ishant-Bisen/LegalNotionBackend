require("dotenv").config();

const { connectDB } = require("./config/db");
const { app } = require("./app");
const { logConsultationEmailStartup } = require("./services/consultationNotifyEmail");

const port = Number(process.env.PORT) || 3000;

connectDB()
  .then(() => {
    app.listen(port, () => {
      console.log(`Server listening on port ${port}`);
      logConsultationEmailStartup();
    });
  })
  .catch((err) => {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  });

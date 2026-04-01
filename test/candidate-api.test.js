const { after, before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { seedAdminAndAgent, TEST_JWT_SECRET } = require("./testAuth");

const minimalPdf = Buffer.from(
  "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
  "utf8"
);

describe(
  "Candidate API",
  { timeout: 600_000 },
  () => {
    let mongod;
    let app;
    let agent;

    before(async () => {
      process.env.JWT_SECRET = TEST_JWT_SECRET;
      if (process.env.TEST_MONGODB_URI) {
        process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
      } else {
        mongod = await MongoMemoryServer.create();
        process.env.MONGODB_URI = mongod.getUri();
      }
      delete require.cache[require.resolve("../src/app")];
      delete require.cache[require.resolve("../src/config/db")];
      delete require.cache[require.resolve("../src/config/authCookies")];
      delete require.cache[require.resolve("../src/config/resumeUpload")];
      const { connectDB } = require("../src/config/db");
      ({ app } = require("../src/app"));
      await connectDB();
      await mongoose.connection.db.dropDatabase().catch(() => {});
      agent = await seedAdminAndAgent(app);
    });

    after(async () => {
      await mongoose.disconnect();
      if (mongod) await mongod.stop();
    });

    it("creates with PDF, lists, gets, downloads resume, patches status, deletes", async () => {
      const create = await request(app)
        .post("/api/candidates")
        .field("name", "Ada Lovelace")
        .field("email", "ada@example.com")
        .field("college", "Cambridge")
        .field("location", "London, UK")
        .field("passoutYear", "2024")
        .attach("resume", minimalPdf, {
          filename: "cv.pdf",
          contentType: "application/pdf",
        })
        .expect(201);

      const id = create.body._id;
      assert.equal(create.body.status, "waiting");
      assert.ok(create.body.resumeFileName);

      const list = await agent
        .get("/api/candidates")
        .query({ status: "waiting" })
        .expect(200);
      assert.ok(list.body.some((c) => String(c._id) === String(id)));

      const one = await agent.get(`/api/candidates/${id}`).expect(200);
      assert.equal(one.body.email, "ada@example.com");

      const dl = await agent
        .get(`/api/candidates/${id}/resume`)
        .expect(200)
        .expect("Content-Type", /pdf/);
      assert.ok(Buffer.isBuffer(dl.body) || typeof dl.body === "object");

      const patched = await agent
        .patch(`/api/candidates/${id}`)
        .set("Content-Type", "application/json")
        .send({ status: "accepted" })
        .expect(200);
      assert.equal(patched.body.status, "accepted");

      await agent.delete(`/api/candidates/${id}`).expect(204);
      await agent.get(`/api/candidates/${id}`).expect(404);
    });
  }
);

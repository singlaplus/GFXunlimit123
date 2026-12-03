const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const {
  createCompanyPageContentRouter,
  validateCompanyPageContent,
} = require("../routes/company-page-content-routes");

const validContent = () => ({
  title: "Simple pricing for every team",
  eyebrow: "Choose a plan",
  intro: "Flexible pricing for creators and teams.",
  highlights: ["Flexible plans"],
  stats: [{ label: "Starter", value: "$19/mo" }],
  footerTitle: "No hidden fees.",
  heroImage: "/api/files/branding/pricingHero-test.png",
  buttons: [{
    id: "explore",
    label: "Explore Assets",
    link: "/explore",
    textColor: "#0f1724",
    backgroundColor: "#ffffff",
  }],
});

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

function createTestApp() {
  const contents = new Map();
  const pool = {
    async query(sql, values) {
      const [slug, jsonContent] = values;
      if (sql.startsWith("SELECT")) {
        return { rows: contents.has(slug) ? [{ content: contents.get(slug) }] : [] };
      }

      const content = JSON.parse(jsonContent);
      if (sql.includes("DO NOTHING")) {
        if (contents.has(slug)) return { rows: [] };
        contents.set(slug, content);
        return { rows: [{ content }] };
      }

      contents.set(slug, content);
      return { rows: [{ content }] };
    },
  };
  const verifyAdmin = (req, res, next) => (
    req.get("authorization") === "Bearer admin"
      ? next()
      : res.status(401).json({ error: "Unauthorized" })
  );
  const app = express();
  app.use(express.json());
  app.use(createCompanyPageContentRouter({ pool, verifyAdmin }));
  return { app, contents };
}

test("publishes company page content across browsers and restricts writes to admins", async (context) => {
  const { app, contents } = createTestApp();
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const initialRead = await fetch(`${baseUrl}/company-pages/pricing/content`);
  assert.equal(initialRead.status, 200);
  assert.deepEqual(await initialRead.json(), { content: null });

  const unauthorizedSave = await fetch(`${baseUrl}/admin/company-pages/pricing/content`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validContent()),
  });
  assert.equal(unauthorizedSave.status, 401);
  assert.equal(contents.size, 0);

  const submittedContent = validContent();
  submittedContent.title = "Updated pricing page";
  const saveResponse = await fetch(`${baseUrl}/admin/company-pages/pricing/content`, {
    method: "PUT",
    headers: {
      authorization: "Bearer admin",
      "content-type": "application/json",
    },
    body: JSON.stringify(submittedContent),
  });
  assert.equal(saveResponse.status, 200);
  const savedContent = (await saveResponse.json()).content;
  assert.equal(savedContent.title, "Updated pricing page");
  assert.equal(savedContent.heroImage, null);

  const publicRead = await fetch(`${baseUrl}/company-pages/pricing/content`);
  assert.equal((await publicRead.json()).content.title, "Updated pricing page");
});

test("migrates browser-cached content only when no server content exists", async (context) => {
  const { app, contents } = createTestApp();
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const migrationUrl = `${baseUrl}/admin/company-pages/pricing/content/migrate`;
  const headers = {
    authorization: "Bearer admin",
    "content-type": "application/json",
  };
  const initialMigration = await fetch(migrationUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(validContent()),
  });
  assert.equal(initialMigration.status, 200);
  assert.equal((await initialMigration.json()).migrated, true);

  const savedContent = validContent();
  savedContent.title = "Server version";
  contents.set("pricing", savedContent);
  const repeatedMigration = await fetch(migrationUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(validContent()),
  });
  assert.equal(repeatedMigration.status, 200);
  const migrationResult = await repeatedMigration.json();
  assert.equal(migrationResult.migrated, false);
  assert.equal(migrationResult.content.title, "Server version");
});

test("rejects unsafe page links and unsupported page slugs", async (context) => {
  const unsafeContent = validContent();
  unsafeContent.buttons[0].link = "javascript:alert(1)";
  assert.match(validateCompanyPageContent(unsafeContent).error, /safe URL scheme/);
  assert.equal(validateCompanyPageContent(validContent()).error, undefined);

  const { app } = createTestApp();
  const server = http.createServer(app);
  const baseUrl = await listen(server);
  context.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  const invalidPage = await fetch(`${baseUrl}/company-pages/unknown/content`);
  assert.equal(invalidPage.status, 404);
});

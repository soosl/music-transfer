import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  cpSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

test("Изоляция CLI, ручной выбор и продолжение без повторных лайков", async (t) => {
  mkdirSync("data", { recursive: true });
  const sandbox = mkdtempSync("data/test-");
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  const dir = "backups/2026-12-10T00-00-00.000Z/";
  const song = {
    id: "1",
    title: "Test",
    artists: ["Artist"],
    url: "https://music.yandex.ru/track/1",
  };
  const c = {
    tracks: [song],
    likes: [song],
    lists: [],
    albums: [],
    artists: [],
  };
  const digest = createHash("sha256").update(JSON.stringify(c)).digest("hex");
  const save = (name, data) =>
    writeFileSync(sandbox + "/" + name, JSON.stringify(data));
  for (const base of ["data/", "web/data/"]) {
    mkdirSync(sandbox + "/" + base + dir, { recursive: true });
    save(base + "active.json", { dir, digest });
    save(base + dir + "collection.json", c);
    save(base + dir + "matches.json", {
      1: { status: "missing", choices: [] },
    });
  }
  const cli = "data/" + dir;
  save(cli + "plan.json", { likes: ["abcdefghijk"], lists: [] });
  save(cli + "state.json", { ratings: {}, targets: {} });
  save("web/data/google.json", { refresh: "test" });
  save("web/data/account.json", "channel");
  mkdirSync(sandbox + "/web/dist", { recursive: true });
  cpSync("backend/dist/server.mjs", sandbox + "/web/dist/server.mjs");
  writeFileSync(
    sandbox + "/fake.mjs",
    `
 let liked=false
 globalThis.fetch=async input=>{
 const path=new URL(input).pathname
 if(path==='/token')return Response.json({access_token:'mock',expires_in:3600})
 if(path.endsWith('/channels'))return Response.json({items:[{id:'channel',snippet:{title:'Test'}}]})
 if(path.endsWith('/getRating'))return Response.json({items:[{videoId:'abcdefghijk',rating:liked?'like':'none'}]})
 if(path.endsWith('/rate')&&!liked){liked=true;return new Response(null,{status:204})}
 throw Error('Unexpected request')
 }`,
  );
  const child = spawn(
    process.execPath,
    ["--import", "./fake.mjs", "web/dist/server.mjs"],
    {
      cwd: sandbox,
      env: {
        WEB_PORT: "0",
        NO_OPEN: "1",
        GOOGLE_CLIENT_ID: "mock",
        GOOGLE_CLIENT_SECRET: "mock",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => child.kill());
  const origin = String(
    await Promise.race([
      once(child.stdout, "data").then(([buf]) => buf),
      once(child, "exit").then(() => {
        throw Error("Тестовый сервер остановился");
      }),
    ]),
  ).trim();
  const get = async () => (await fetch(origin + "/api")).json();
  const post = (body, from = origin) =>
    fetch(origin + "/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: from },
      body: JSON.stringify(body),
    });
  const action = async (body) => {
    assert.equal(
      (await post({ revision: (await get()).web.revision, ...body })).status,
      202,
    );
    for (let n = 0; n < 150; n++) {
      const r = await get();
      if (!r.job.busy) return r;
      await wait(20);
    }
    assert.fail("Timeout");
  };
  assert.equal(
    (await post({ action: "apply" }, "https://example.org")).status,
    403,
  );
  assert.equal((await fetch(origin + "/data/google.json")).status, 404);
  assert.equal((await post({ action: "unexpected" })).status, 400);
  assert.equal((await post({ action: "apply", confirm: true })).status, 400);
  assert.equal((await post(null)).status, 400);
  assert.equal(
    (
      await post({
        action: "choose",
        track: "1",
        id: "wrong",
        revision: (await get()).web.revision,
      })
    ).status,
    400,
  );
  assert.equal((await get()).cli.pending, 1);
  assert.match(
    (await action({ action: "apply", confirm: true })).job.error,
    /CLI/,
  );
  const chosen = await action({
    action: "choose",
    track: "1",
    manual: true,
    id: "abcdefghijk",
  });
  assert.equal(chosen.web.left.likes, 1);
  assert.equal(chosen.web.targets, 0);
  assert.equal(
    JSON.parse(readFileSync(sandbox + "/" + cli + "matches.json"))["1"].status,
    "missing",
  );
  save(cli + "state.json", { ratings: { abcdefghijk: "added" }, targets: {} });
  assert.match((await action({ action: "apply" })).job.error, /Подтвердите/);
  for (let i = 0; i < 2; i++) {
    const result = await action({ action: "apply", confirm: true });
    assert.equal(result.job.error, "");
    assert.equal(result.web.verified, true);
    assert.equal(result.web.left.likes, 0);
  }
});
